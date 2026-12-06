import { MessageThreadSkeleton } from "@/components/chat/ChatSkeletons";
import { MessagesList } from "@/components/chat/MessagesList";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "@/navigation/routerCompat";
import type { ChatSession, UserRole } from "@/types/chat";
import { apiClient } from "@/utils/api";
import type {
  ChatConversationActivityPayload,
  ChatPreferences,
} from "@/utils/chatStorage";
import {
  CHAT_CONVERSATION_ACTIVITY_EVENT,
  DEFAULT_CHAT_PREFERENCES,
  isConversationCacheFresh,
  loadChatPreferences,
  readConversationCache,
  saveChatPreferences,
  writeConversationCache,
} from "@/utils/chatStorage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  DeviceEventEmitter,
  Platform,
  StyleSheet,
  View,
} from "react-native";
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

  const { usuario, token, isLoading: authLoading } = useAuth();
  const activeRole: UserRole =
    usuario?.rol === "PROFESIONAL" || usuario?.profesional != null
      ? "PROFESIONAL"
      : "CLIENTE";

  const [chats, setChats] = useState<ChatSession[]>([]);
  const chatsRef = useRef<ChatSession[]>([]);
  const [preferences, setPreferences] = useState<ChatPreferences>(
    DEFAULT_CHAT_PREFERENCES,
  );
  const preferencesRef = useRef<ChatPreferences>(DEFAULT_CHAT_PREFERENCES);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hasResolvedRef = useRef(false);
  const fetchInFlightRef = useRef<Promise<void> | null>(null);
  const sessionKey = `${usuario?.id ?? ""}:${activeRole}`;
  const sessionKeyRef = useRef(sessionKey);

  const {
    hiddenChatIds,
    archivedChatIds,
    clearedAtByChat,
    dismissedIncomingChatIds,
  } = preferences;

  const commitChats = useCallback(
    (nextChats: ChatSession[]) => {
      chatsRef.current = nextChats;
      setChats(nextChats);

      if (usuario?.id) {
        writeConversationCache(usuario.id, activeRole, nextChats);
      }
    },
    [usuario?.id, activeRole],
  );

  const updatePreferences = useCallback(
    (updater: (prev: ChatPreferences) => ChatPreferences) => {
      const previous = preferencesRef.current;
      const next = updater(previous);
      if (next === previous) return;

      preferencesRef.current = next;
      setPreferences(next);

      if (usuario?.id) {
        void saveChatPreferences(usuario.id, next);
      }
    },
    [usuario?.id],
  );

  // Una sola lectura de preferencias por usuario; chat.tsx y MessagesList.tsx
  // comparten este estado en memoria.
  useEffect(() => {
    let cancelled = false;

    if (!usuario?.id) {
      preferencesRef.current = DEFAULT_CHAT_PREFERENCES;
      setPreferences(DEFAULT_CHAT_PREFERENCES);
      return;
    }

    loadChatPreferences(usuario.id)
      .then((loaded) => {
        if (cancelled) return;
        preferencesRef.current = loaded;
        setPreferences(loaded);
      })
      .catch(() => {
        if (cancelled) return;
        preferencesRef.current = DEFAULT_CHAT_PREFERENCES;
        setPreferences(DEFAULT_CHAT_PREFERENCES);
      });

    return () => {
      cancelled = true;
    };
  }, [usuario?.id]);

  // Al cambiar de usuario o rol se pinta al instante la última lista cacheada.
  useEffect(() => {
    sessionKeyRef.current = sessionKey;
    fetchInFlightRef.current = null;

    const userId = usuario?.id;
    if (!userId) {
      chatsRef.current = [];
      setChats([]);
      hasResolvedRef.current = !authLoading;
      setIsInitialLoading(authLoading);
      setIsRefreshing(false);
      setLoadError(null);
      return;
    }

    const cached = readConversationCache(userId, activeRole);
    const next = cached?.chats ?? [];
    chatsRef.current = next;
    setChats(next);
    hasResolvedRef.current = cached !== null;
    setIsInitialLoading(cached === null);
    setIsRefreshing(false);
    setLoadError(null);
  }, [sessionKey, usuario?.id, activeRole, authLoading]);

  const fetchConversaciones = useCallback(
    async (options?: { force?: boolean }) => {
      const userId = usuario?.id;
      if (!userId || !token) {
        chatsRef.current = [];
        setChats([]);
        setIsInitialLoading(false);
        setIsRefreshing(false);
        setLoadError(null);
        return;
      }

      const cached = readConversationCache(userId, activeRole);
      if (cached && !options?.force && isConversationCacheFresh(cached)) {
        hasResolvedRef.current = true;
        setIsInitialLoading(false);
        setIsRefreshing(false);
        setLoadError(null);
        return;
      }

      if (fetchInFlightRef.current) {
        return fetchInFlightRef.current;
      }

      const requestSessionKey = sessionKeyRef.current;
      const hasDataBeforeRequest =
        cached !== null || hasResolvedRef.current || chatsRef.current.length > 0;

      if (hasDataBeforeRequest) {
        setIsRefreshing(true);
      } else {
        setIsInitialLoading(true);
      }
      setLoadError(null);

      let request: Promise<void>;
      request = (async () => {
        try {
          // Al saltar la caché HTTP, la lista se revalida contra la red cuando
          // la caché propia venció; si está fresca ni siquiera se llega acá.
          const res = await apiClient("/api/chat/conversaciones", {
            bypassCache: true,
          });
          const data = res.ok ? await res.json() : null;

          // Si cambió la sesión o el rol mientras la request estaba en vuelo,
          // se descarta para no mezclar datos entre usuarios.
          if (sessionKeyRef.current !== requestSessionKey) return;

          if (Array.isArray(data?.conversaciones)) {
            commitChats(sortChatsByRecent(data.conversaciones));
            hasResolvedRef.current = true;
            setLoadError(null);
          } else {
            // Un error HTTP o una respuesta inválida no debe convertirse en un
            // vacío legítimo ni contaminar la caché con una lista falsa.
            setLoadError(
              hasDataBeforeRequest
                ? "No se pudieron actualizar las conversaciones."
                : "No pudimos cargar tus conversaciones.",
            );
          }
        } catch (err) {
          console.error("Error al cargar conversaciones:", err);
          // Ante un fallo se conserva la lista cacheada/en pantalla.
          if (sessionKeyRef.current === requestSessionKey) {
            setLoadError(
              hasDataBeforeRequest
                ? "No se pudieron actualizar las conversaciones."
                : "No pudimos cargar tus conversaciones.",
            );
          }
        } finally {
          if (sessionKeyRef.current === requestSessionKey) {
            setIsInitialLoading(false);
            setIsRefreshing(false);
          }
        }
      })();

      fetchInFlightRef.current = request;
      request
        .then(
          () => {
            if (fetchInFlightRef.current === request) {
              fetchInFlightRef.current = null;
            }
          },
          () => {
            if (fetchInFlightRef.current === request) {
              fetchInFlightRef.current = null;
            }
          },
        )
        .catch(() => {});

      return request;
    },
    [usuario?.id, token, activeRole, commitChats],
  );

  // Refresco al recuperar el foco respetando el TTL: si la caché es reciente
  // no se vuelve a pedir la lista.
  useFocusEffect(
    useCallback(() => {
      if (!usuario?.id || !token) return;

      const cached = readConversationCache(usuario.id, activeRole);
      if (cached) {
        hasResolvedRef.current = true;
        setIsInitialLoading(false);
        if (chatsRef.current.length === 0) {
          chatsRef.current = cached.chats;
          setChats(cached.chats);
        }
        if (isConversationCacheFresh(cached)) {
          setIsRefreshing(false);
          return;
        }
      }

      void fetchConversaciones();
    }, [usuario?.id, token, activeRole, fetchConversaciones]),
  );

  // Al abrir desde una notificación solo se selecciona el chat; la lista ya
  // viene de caché y no se fuerza una recarga.
  useEffect(() => {
    if (chatId) {
      setActiveChatId(chatId);
    }
  }, [chatId]);

  const applyConversationActivity = useCallback(
    (activity: ChatConversationActivityPayload) => {
      const userId = usuario?.id;
      if (!userId || !activity.chatId) return;

      const current = chatsRef.current;
      if (!current.some((chat) => chat.id === activity.chatId)) {
        // Conversación desconocida (por ejemplo, nueva consulta): se pide la
        // lista una sola vez para incorporarla sin fabricar participantes.
        void fetchConversaciones({ force: true });
        return;
      }

      const isActive = activeChatId === activity.chatId;
      const nowIso = activity.timestamp || new Date().toISOString();

      const updated = current.map((chat) => {
        if (chat.id !== activity.chatId) return chat;

        if (activity.kind === "read") {
          return chat.unreadCount === 0
            ? chat
            : { ...chat, unreadCount: 0 };
        }

        const isIncoming = Boolean(
          activity.senderId && activity.senderId !== userId,
        );
        const unreadCount = isActive
          ? 0
          : isIncoming
            ? (chat.unreadCount || 0) + 1
            : chat.unreadCount;

        return {
          ...chat,
          lastMessage: activity.text ?? chat.lastMessage,
          timestamp: "Ahora",
          updatedAt: nowIso,
          unreadCount,
        } as ChatSession;
      });

      if (updated.every((chat, index) => chat === current[index])) {
        return;
      }

      commitChats(sortChatsByRecent(updated));

      if (activity.kind === "message") {
        updatePreferences((prev) => {
          if (!prev.archivedChatIds.includes(activity.chatId)) return prev;
          return {
            ...prev,
            archivedChatIds: prev.archivedChatIds.filter(
              (id) => id !== activity.chatId,
            ),
          };
        });
      }
    },
    [
      usuario?.id,
      activeChatId,
      commitChats,
      fetchConversaciones,
      updatePreferences,
    ],
  );

  // El socket de la conversación emite actividad de mensajes; así la bandeja y
  // su caché se actualizan sin recargar la lista completa.
  useEffect(() => {
    if (!usuario?.id) return;

    const subscription = DeviceEventEmitter.addListener(
      CHAT_CONVERSATION_ACTIVITY_EVENT,
      (payload: ChatConversationActivityPayload) => {
        if (!payload?.chatId) return;
        applyConversationActivity(payload);
      },
    );

    return () => subscription.remove();
  }, [usuario?.id, applyConversationActivity]);

  const handleDeleteChat = useCallback(
    (id: string) => {
      updatePreferences((prev) => ({
        ...prev,
        hiddenChatIds: Array.from(new Set([...prev.hiddenChatIds, id])),
        archivedChatIds: prev.archivedChatIds.filter((item) => item !== id),
      }));
    },
    [updatePreferences],
  );

  const handleToggleArchiveChat = useCallback(
    (id: string) => {
      updatePreferences((prev) => {
        const exists = prev.archivedChatIds.includes(id);
        return {
          ...prev,
          archivedChatIds: exists
            ? prev.archivedChatIds.filter((item) => item !== id)
            : Array.from(new Set([...prev.archivedChatIds, id])),
        };
      });
    },
    [updatePreferences],
  );

  const handleClearChatMessages = useCallback(
    (id: string) => {
      const now = Date.now();
      updatePreferences((prev) => ({
        ...prev,
        clearedAtByChat: { ...prev.clearedAtByChat, [id]: now },
      }));

      const updated = chatsRef.current.map((chat) =>
        chat.id === id
          ? {
              ...chat,
              messages: [],
              lastMessage: "Mensajes vaciados",
              timestamp: "Ahora",
            }
          : chat,
      );
      commitChats(updated);
    },
    [commitChats, updatePreferences],
  );

  const handleDismissIncomingChat = useCallback(
    (id: string) => {
      updatePreferences((prev) => ({
        ...prev,
        dismissedIncomingChatIds: Array.from(
          new Set([...prev.dismissedIncomingChatIds, id]),
        ),
      }));
    },
    [updatePreferences],
  );

  const handleSelectChat = useCallback(
    (id: string) => {
      setActiveChatId(id);

      const hasUnread = chatsRef.current.some(
        (chat) => chat.id === id && chat.unreadCount > 0,
      );
      if (hasUnread) {
        commitChats(
          chatsRef.current.map((chat) =>
            chat.id === id ? { ...chat, unreadCount: 0 } : chat,
          ),
        );
      }
    },
    [commitChats],
  );

  const handleMessageSentOrReceived = useCallback(
    (targetChatId: string, text: string) => {
      applyConversationActivity({
        chatId: targetChatId,
        kind: "message",
        text,
        timestamp: new Date().toISOString(),
        senderId: usuario?.id ?? null,
      });
    },
    [applyConversationActivity, usuario?.id],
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

  const handleBackToInbox = useCallback(() => {
    setActiveChatId(null);
    router.replace("/(tabs)/chat");
    // Sin recarga forzada: la caché ya se actualizó de forma optimista con la
    // actividad del socket y useFocusEffect respeta el TTL al volver a la tab.
  }, [router]);

  useEffect(() => {
    if (!activeChatId || Platform.OS === "web") return;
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
          fallback={
            <View
              style={{ flex: 1, backgroundColor: colors.background }}
            >
              <MessageThreadSkeleton colors={colors} isDark={isDark} />
            </View>
          }
        >
          <ActiveConversation
            key={activeChat.id}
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
          dismissedChatIds={dismissedIncomingChatIds}
          onSelectChat={handleSelectChat}
          onDeleteChat={handleDeleteChat}
          onToggleArchiveChat={handleToggleArchiveChat}
          onClearChatMessages={handleClearChatMessages}
          onDismissIncomingChat={handleDismissIncomingChat}
          activeRole={activeRole}
          colors={colors}
          isDark={isDark}
          isInitialLoading={isInitialLoading}
          isRefreshing={isRefreshing}
          loadError={loadError}
          onRetry={() => {
            void fetchConversaciones({ force: true });
          }}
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
