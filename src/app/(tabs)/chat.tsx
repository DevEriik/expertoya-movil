import { MessagesList } from "@/components/chat/MessagesList";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useLocalSearchParams, useRouter } from "@/navigation/routerCompat";
import type { ChatSession, UserRole } from "@/types/chat";
import { apiClient } from "@/utils/api";
import { getToken, saveToken } from "@/utils/secureStore";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// La conversación arrastra socket, pickers y audio: se carga al abrir un chat.
const ActiveConversation = React.lazy(() =>
  import("@/components/chat/ActiveConversation").then((m) => ({
    default: m.ActiveConversation,
  })),
);

function getChatSortTime(chat: ChatSession): number {
  const anyChat = chat as any;
  const candidates = [
    anyChat.updatedAt,
    anyChat.updated_at,
    anyChat.lastMessageAt,
    anyChat.last_message_at,
    anyChat.messages && anyChat.messages.length > 0
      ? anyChat.messages[anyChat.messages.length - 1]?.enviado_en ||
        anyChat.messages[anyChat.messages.length - 1]?.timestamp
      : null,
    anyChat.createdAt,
    anyChat.created_at,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const parsed = new Date(raw).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function sortChatsByRecent(list: ChatSession[]): ChatSession[] {
  return [...list].sort((a, b) => getChatSortTime(b) - getChatSortTime(a));
}

export default function ChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();
  const { chatId } = useLocalSearchParams<{ chatId?: string }>();

  const { usuario, token } = useAuth();
  const activeRole: UserRole =
    usuario?.rol === "PROFESIONAL" || usuario?.profesional != null
      ? "PROFESIONAL"
      : "CLIENTE";

  const [chats, setChats] = useState<ChatSession[]>([]);
  const [hiddenChatIds, setHiddenChatIds] = useState<string[]>([]);
  const [archivedChatIds, setArchivedChatIds] = useState<string[]>([]);
  const [clearedAtByChat, setClearedAtByChat] = useState<
    Record<string, number>
  >({});
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  useEffect(() => {
    if (!usuario?.id) {
      setHiddenChatIds([]);
      setArchivedChatIds([]);
      setClearedAtByChat({});
      return;
    }

    getToken(`hidden_chats_${usuario.id}`)
      .then((raw) => {
        if (!raw) return setHiddenChatIds([]);
        const parsed = JSON.parse(raw);
        setHiddenChatIds(Array.isArray(parsed) ? parsed : []);
      })
      .catch(() => setHiddenChatIds([]));

    getToken(`archived_chats_${usuario.id}`)
      .then((raw) => {
        if (!raw) return setArchivedChatIds([]);
        const parsed = JSON.parse(raw);
        setArchivedChatIds(Array.isArray(parsed) ? parsed : []);
      })
      .catch(() => setArchivedChatIds([]));

    getToken(`cleared_chats_at_${usuario.id}`)
      .then((raw) => {
        if (!raw) return setClearedAtByChat({});
        const parsed = JSON.parse(raw);
        setClearedAtByChat(parsed && typeof parsed === "object" ? parsed : {});
      })
      .catch(() => setClearedAtByChat({}));
  }, [usuario?.id]);

  const handleDeleteChat = async (id: string) => {
    const nextHidden = Array.from(new Set([...hiddenChatIds, id]));
    const nextArchived = archivedChatIds.filter((item) => item !== id);
    setHiddenChatIds(nextHidden);
    setArchivedChatIds(nextArchived);
    if (usuario?.id) {
      await saveToken(
        `hidden_chats_${usuario.id}`,
        JSON.stringify(nextHidden),
      ).catch(() => {});
      await saveToken(
        `archived_chats_${usuario.id}`,
        JSON.stringify(nextArchived),
      ).catch(() => {});
    }
  };

  const handleToggleArchiveChat = async (id: string) => {
    const exists = archivedChatIds.includes(id);
    const nextArchived = exists
      ? archivedChatIds.filter((item) => item !== id)
      : Array.from(new Set([...archivedChatIds, id]));
    setArchivedChatIds(nextArchived);
    if (usuario?.id) {
      await saveToken(
        `archived_chats_${usuario.id}`,
        JSON.stringify(nextArchived),
      ).catch(() => {});
    }
  };

  const handleClearChatMessages = async (id: string) => {
    const now = Date.now();
    const nextCleared = { ...clearedAtByChat, [id]: now };
    setClearedAtByChat(nextCleared);
    setChats((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              messages: [],
              lastMessage: "Mensajes vaciados",
              timestamp: "Ahora",
            }
          : c,
      ),
    );
    if (usuario?.id) {
      await saveToken(
        `cleared_chats_at_${usuario.id}`,
        JSON.stringify(nextCleared),
      ).catch(() => {});
    }
  };

  const handleMessageSentOrReceived = useCallback(
    (targetChatId: string, text: string) => {
      setArchivedChatIds((prev) => {
        const filtered = prev.filter((item) => item !== targetChatId);
        if (usuario?.id) {
          saveToken(
            `archived_chats_${usuario.id}`,
            JSON.stringify(filtered),
          ).catch(() => {});
        }
        return filtered;
      });

      setChats((prev) => {
        const updated = prev.map((c) =>
          c.id === targetChatId
            ? ({
                ...c,
                lastMessage: text,
                timestamp: "Ahora",
                updatedAt: new Date().toISOString(),
              } as ChatSession)
            : c,
        );
        return sortChatsByRecent(updated);
      });
    },
    [usuario?.id],
  );

  const visibleChats = useMemo(() => {
    const filtered = chats
      .filter((c) => !hiddenChatIds.includes(c.id))
      .map((c) =>
        clearedAtByChat[c.id]
          ? {
              ...c,
              messages: [],
              lastMessage: "Sin mensajes visibles",
            }
          : c,
      );
    return sortChatsByRecent(filtered);
  }, [chats, hiddenChatIds, clearedAtByChat]);

  const fetchConversaciones = useCallback(() => {
    if (!token) {
      setChats([]);
      return;
    }

    apiClient("/api/chat/conversaciones")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.conversaciones)) {
          setChats(sortChatsByRecent(data.conversaciones));
        } else {
          setChats([]);
        }
      })
      .catch((err) => {
        console.error("Error al cargar conversaciones:", err);
        setChats([]);
      });
  }, [token]);

  useEffect(() => {
    fetchConversaciones();
  }, [fetchConversaciones, activeRole]);

  useEffect(() => {
    if (chatId) {
      setActiveChatId(chatId);
      fetchConversaciones();
    }
  }, [chatId, fetchConversaciones]);

  const handleBackToInbox = useCallback(() => {
    setActiveChatId(null);
    router.replace("/(tabs)/chat");
    fetchConversaciones();
  }, [router, fetchConversaciones]);

  useEffect(() => {
    if (!activeChatId) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        handleBackToInbox();
        return true;
      },
    );
    return () => subscription.remove();
  }, [activeChatId, handleBackToInbox]);

  const isProRole = activeRole === "PROFESIONAL";
  const activeChat =
    chats.find((c) => c.id === activeChatId) ||
    (activeChatId
      ? ({
          id: activeChatId,
          client: isProRole
            ? {
                id: "",
                name: "Cliente",
                profession: "Cliente",
                avatar: null,
                isVerified: true,
                role: "CLIENTE",
              }
            : {
                id: usuario?.id || "",
                name:
                  `${usuario?.nombre || ""} ${usuario?.apellido || ""}`.trim() ||
                  "Cliente",
                profession: "Cliente",
                avatar: null,
                isVerified: true,
                role: "CLIENTE",
              },
          professional: isProRole
            ? {
                id: usuario?.id || "",
                name:
                  `${usuario?.nombre || ""} ${usuario?.apellido || ""}`.trim() ||
                  "Profesional",
                profession: "Servicio",
                avatar: null,
                isVerified: true,
                role: "PROFESIONAL",
              }
            : {
                id: "",
                name: "Profesional",
                profession: "Servicio",
                avatar: null,
                isVerified: true,
                role: "PROFESIONAL",
              },
          lastMessage: "",
          timestamp: "Ahora",
          unreadCount: 0,
          status: "EN PROGRESO",
          escrowStatus: "HELD",
          escrowAmount: "$0",
          messages: [],
        } as ChatSession)
      : null);

  const activeClearedAt = activeChat
    ? clearedAtByChat[activeChat.id]
    : undefined;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top,
        },
      ]}
    >
      {activeChat ? (
        <React.Suspense
          fallback={<View style={{ flex: 1, backgroundColor: colors.background }} />}
        >
          <ActiveConversation
            chat={activeChat}
            activeRole={activeRole}
            colors={colors}
            isDark={isDark}
            clearedAt={activeClearedAt}
            onBack={handleBackToInbox}
            onSendMessage={handleMessageSentOrReceived}
          />
        </React.Suspense>
      ) : (
        <MessagesList
          chats={visibleChats}
          archivedChatIds={archivedChatIds}
          onSelectChat={(id) => setActiveChatId(id)}
          onDeleteChat={handleDeleteChat}
          onToggleArchiveChat={handleToggleArchiveChat}
          onClearChatMessages={handleClearChatMessages}
          activeRole={activeRole}
          colors={colors}
          isDark={isDark}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
