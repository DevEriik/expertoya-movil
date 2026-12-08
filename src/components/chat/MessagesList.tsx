import { SkeletonInline } from "@/components/ui/Skeleton";
import { Ionicons } from "@/components/ui/VectorIcons";
import UserAvatar from "@/components/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/navigation/routerCompat";
import React, { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { ChatSession, UserRole } from "../../types/chat";
import { ChatListErrorState, ConversationListSkeleton } from "./ChatSkeletons";
import { ChatStatusBadge } from "./ChatStatusBadge";

interface ChatRowProps {
  chat: ChatSession;
  userId?: string;
  activeRole: UserRole;
  colors: any;
  isDark: boolean;
  onSelectChat: (chatId: string) => void;
  onOpenMenu: (chat: ChatSession) => void;
}

const ChatRow = React.memo(function ChatRow({
  chat,
  userId,
  activeRole,
  colors,
  isDark,
  onSelectChat,
  onOpenMenu,
}: ChatRowProps) {
  const isUserTheProfessional =
    userId && chat.client?.id
      ? userId !== chat.client.id
      : activeRole === "PROFESIONAL";
  const otherPerson = isUserTheProfessional ? chat.client : chat.professional;

            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => onSelectChat(chat.id)}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: isDark ? "#374151" : "#F1F5F9",
                  },
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`Conversación con ${otherPerson.name}, último mensaje: ${chat.lastMessage}`}
              >
                <View style={styles.avatarContainer}>
                  <UserAvatar
                    uri={otherPerson.avatar}
                    name={otherPerson.name}
                    size={52}
                  />
                  {chat.unreadCount > 0 && (
                    <View
                      style={[
                        styles.unreadBadge,
                        { borderColor: colors.backgroundElement },
                      ]}
                    >
                      <Text style={styles.unreadText}>{chat.unreadCount}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.cardContent}>
                  <View style={styles.topRow}>
                    <View style={styles.nameRow}>
                      <Text
                        style={[styles.name, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {otherPerson.name}
                      </Text>
                      {otherPerson.isVerified && (
                        <Ionicons
                          name="checkmark-circle"
                          size={16}
                          color="#10B981"
                          style={styles.checkIcon}
                        />
                      )}
                    </View>

                    <View style={styles.topRightActions}>
                      <Text
                        style={[
                          styles.timestamp,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {chat.timestamp}
                      </Text>
                      <TouchableOpacity
                        onPress={(e: any) => {
                          e?.stopPropagation?.();
                          onOpenMenu(chat);
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={styles.moreMenuBtn}
                        accessibilityLabel="Opciones de conversación"
                      >
                        <Ionicons
                          name="ellipsis-vertical"
                          size={18}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.bottomRow}>
                    <Text
                      style={[
                        styles.lastMessage,
                        { color: colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {chat.lastMessage || "Sin mensajes aún"}
                    </Text>
                    <ChatStatusBadge status={chat.status} isDark={isDark} />
                  </View>
                </View>
              </TouchableOpacity>
            );
});

interface EmptyChatsStateProps {
  tabMode: "ACTIVOS" | "ARCHIVADOS";
  activeRole: UserRole;
  colors: any;
  onSearch: () => void;
}

const EmptyChatsState = ({
  tabMode,
  activeRole,
  colors,
  onSearch,
}: EmptyChatsStateProps) => (
        <View style={styles.emptyStateCard}>
          <View style={styles.emptyIconCircle}>
            <Ionicons
              name={
                tabMode === "ARCHIVADOS"
                  ? "archive-outline"
                  : "chatbubbles-outline"
              }
              size={42}
              color="#FF8C00"
            />
          </View>

          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {tabMode === "ARCHIVADOS"
              ? "No tienes chats archivados"
              : "No tienes conversaciones activas"}
          </Text>

          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            {tabMode === "ARCHIVADOS"
              ? "Las conversaciones que archives desde el menú ⋮ aparecerán aquí."
              : activeRole === "CLIENTE"
                ? 'Busca un profesional de oficio en la pestaña Búsqueda y presiona "Contactar" para iniciar una conversación segura.'
                : "Aún no has recibido consultas de clientes. Cuando un cliente te envíe un mensaje, aparecerá aquí."}
          </Text>

          {tabMode === "ACTIVOS" && activeRole === "CLIENTE" && (
            <TouchableOpacity
              style={styles.searchRedirectBtn}
              onPress={() => onSearch()}
              activeOpacity={0.8}
            >
              <Ionicons
                name="search"
                size={18}
                color="#FFFFFF"
                style={{ marginRight: 8 }}
              />
              <Text style={styles.searchRedirectBtnText}>
                Buscar Profesionales
              </Text>
            </TouchableOpacity>
          )}
        </View>
);

interface Props {
  chats: ChatSession[];
  archivedChatIds?: string[];
  dismissedChatIds?: string[];
  onSelectChat: (chatId: string) => void;
  onDeleteChat?: (chatId: string) => void;
  onToggleArchiveChat?: (chatId: string) => void;
  onClearChatMessages?: (chatId: string) => void;
  onDismissIncomingChat?: (chatId: string) => void;
  activeRole: UserRole;
  colors: any;
  isDark?: boolean;
  isInitialLoading?: boolean;
  isRefreshing?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
}

function isTrabajoFinalizado(chat: ChatSession): boolean {
  const estado = String(chat.status || "")
    .toUpperCase()
    .trim();
  const escrow = String(chat.escrowStatus || "")
    .toUpperCase()
    .trim();
  return (
    estado === "COMPLETADO" ||
    estado === "COMPLETADA" ||
    estado === "FINALIZADO" ||
    estado === "FINALIZADA" ||
    estado === "CANCELADO" ||
    estado === "CANCELADA" ||
    escrow === "RELEASED" ||
    escrow === "REFUNDED"
  );
}

export const MessagesList: React.FC<Props> = ({
  chats,
  archivedChatIds = [],
  dismissedChatIds = [],
  onSelectChat,
  onDeleteChat,
  onToggleArchiveChat,
  onClearChatMessages,
  onDismissIncomingChat,
  activeRole,
  colors,
  isDark = false,
  isInitialLoading = false,
  isRefreshing = false,
  loadError = null,
  onRetry,
}) => {
  const router = useRouter();
  const { usuario } = useAuth();

  const [tabMode, setTabMode] = useState<"ACTIVOS" | "ARCHIVADOS">("ACTIVOS");
  const [menuTargetChat, setMenuTargetChat] = useState<ChatSession | null>(
    null,
  );
  const [confirmClearChat, setConfirmClearChat] = useState<ChatSession | null>(
    null,
  );
  const [confirmDeleteChat, setConfirmDeleteChat] =
    useState<ChatSession | null>(null);
  const [lockedDeleteNotice, setLockedDeleteNotice] = useState<string | null>(
    null,
  );

  const handleDismissIncomingPrompt = useCallback(
    (chatId: string) => {
      onDismissIncomingChat?.(chatId);
    },
    [onDismissIncomingChat],
  );

  const activeChats = useMemo(
    () => chats.filter((c) => !archivedChatIds.includes(c.id)),
    [chats, archivedChatIds],
  );

  const archivedChats = useMemo(
    () => chats.filter((c) => archivedChatIds.includes(c.id)),
    [chats, archivedChatIds],
  );

  const displayedChats = tabMode === "ACTIVOS" ? activeChats : archivedChats;
  const showCounts = !isInitialLoading || chats.length > 0;

  const incomingChat =
    tabMode === "ACTIVOS" &&
    activeRole === "PROFESIONAL" &&
    activeChats.length > 0
      ? activeChats.find((c) => !dismissedChatIds.includes(c.id))
      : null;

  const handleSelectChat = useCallback(
    (chatId: string) => onSelectChat(chatId),
    [onSelectChat],
  );

  const handleOpenMenu = useCallback(
    (chat: ChatSession) => setMenuTargetChat(chat),
    [],
  );

  const handleSearchRedirect = useCallback(() => {
    router.push("/(tabs)/search");
  }, [router]);

  const keyExtractor = useCallback((chat: ChatSession) => chat.id, []);

  const renderChatItem = useCallback(
    ({ item }: { item: ChatSession }) => (
      <ChatRow
        chat={item}
        userId={usuario?.id}
        activeRole={activeRole}
        colors={colors}
        isDark={isDark}
        onSelectChat={handleSelectChat}
        onOpenMenu={handleOpenMenu}
      />
    ),
    [
      activeRole,
      colors,
      handleOpenMenu,
      handleSelectChat,
      isDark,
      usuario?.id,
    ],
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        data={displayedChats}
        keyExtractor={keyExtractor}
        renderItem={renderChatItem}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        ListEmptyComponent={
          isInitialLoading ? (
            <ConversationListSkeleton colors={colors} isDark={isDark} />
          ) : loadError && chats.length === 0 ? (
            <ChatListErrorState
              colors={colors}
              isDark={isDark}
              onRetry={onRetry}
            />
          ) : (
            <EmptyChatsState
              tabMode={tabMode}
              activeRole={activeRole}
              colors={colors}
              onSearch={handleSearchRedirect}
            />
          )
        }
        ListHeaderComponent={
          <>
            <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]}>Mensajes</Text>
          {isRefreshing && (
            <SkeletonInline
              color={colors.backgroundSelected}
              width={44}
              height={6}
              style={styles.refreshIndicator}
            />
          )}
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {activeRole === "CLIENTE"
            ? "Comunícate de forma segura con profesionales de confianza."
            : "Gestiona las consultas y solicitudes de tus clientes."}
        </Text>

        {/* Pestañas Activos / Archivados */}
        <View style={styles.filterTabsRow}>
          <TouchableOpacity
            style={[
              styles.filterTabBtn,
              {
                backgroundColor:
                  tabMode === "ACTIVOS" ? "#FF8C00" : colors.backgroundElement,
                borderColor:
                  tabMode === "ACTIVOS"
                    ? "#FF8C00"
                    : isDark
                      ? "#374151"
                      : "#E2E8F0",
              },
            ]}
            onPress={() => setTabMode("ACTIVOS")}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.filterTabText,
                { color: tabMode === "ACTIVOS" ? "#FFFFFF" : colors.text },
              ]}
            >
              {showCounts ? `Activos (${activeChats.length})` : "Activos"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterTabBtn,
              {
                backgroundColor:
                  tabMode === "ARCHIVADOS"
                    ? "#FF8C00"
                    : colors.backgroundElement,
                borderColor:
                  tabMode === "ARCHIVADOS"
                    ? "#FF8C00"
                    : isDark
                      ? "#374151"
                      : "#E2E8F0",
              },
            ]}
            onPress={() => setTabMode("ARCHIVADOS")}
            activeOpacity={0.8}
          >
            <Ionicons
              name="archive-outline"
              size={14}
              color={
                tabMode === "ARCHIVADOS" ? "#FFFFFF" : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.filterTabText,
                { color: tabMode === "ARCHIVADOS" ? "#FFFFFF" : colors.text },
              ]}
            >
              {showCounts
                ? `Archivados (${archivedChats.length})`
                : "Archivados"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loadError && chats.length > 0 && (
        <View
          style={[
            styles.refreshErrorBanner,
            {
              backgroundColor: isDark ? "rgba(245, 158, 11, 0.12)" : "#FFFBEB",
              borderColor: isDark ? "rgba(251, 191, 36, 0.35)" : "#FDE68A",
            },
          ]}
        >
          <Ionicons
            name="cloud-offline-outline"
            size={16}
            color={isDark ? "#FBBF24" : "#B45309"}
          />
          <Text
            style={[
              styles.refreshErrorText,
              { color: isDark ? "#FBBF24" : "#92400E" },
            ]}
          >
            {loadError}
          </Text>
          {onRetry && (
            <TouchableOpacity
              onPress={onRetry}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.refreshErrorAction}>Reintentar</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {incomingChat && (
        <View
          style={[
            styles.incomingCard,
            {
              backgroundColor: isDark ? "#1E293B" : "#FEF3E0",
              borderColor: isDark ? "#FF8C00" : "#FFB74D",
            },
          ]}
        >
          <View style={styles.incomingHeaderRow}>
            <View
              style={{ flexDirection: "row", alignItems: "center", flex: 1 }}
            >
              <View style={styles.incomingIconCircle}>
                <Ionicons
                  name="chatbubble-ellipses"
                  size={18}
                  color="#FF8C00"
                />
              </View>
              <Text
                style={[
                  styles.incomingHeaderTitle,
                  { color: isDark ? "#FDFCF4" : "#283593" },
                ]}
              >
                Nueva consulta recibida
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => handleDismissIncomingPrompt(incomingChat.id)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.closeIncomingBtn}
              accessibilityLabel="Cerrar aviso de nueva consulta"
            >
              <Ionicons
                name="close"
                size={20}
                color={isDark ? "#CBD5E1" : "#475569"}
              />
            </TouchableOpacity>
          </View>

          <Text
            style={[
              styles.incomingBodyText,
              { color: isDark ? "#CBD5E1" : "#334155" },
            ]}
          >
            <Text style={{ fontWeight: "700" }}>
              {incomingChat.client.name}
            </Text>{" "}
            te ha enviado un mensaje:
          </Text>

          <View
            style={[
              styles.incomingMessageSnippet,
              { backgroundColor: isDark ? "#111827" : "#FFFFFF" },
            ]}
          >
            <Text
              style={[
                styles.incomingMessageText,
                { color: isDark ? "#E2E8F0" : "#1E293B" },
              ]}
              numberOfLines={2}
            >
              "{incomingChat.lastMessage || "Nueva consulta"}"
            </Text>
          </View>

          <Text
            style={[
              styles.incomingQuestion,
              { color: isDark ? "#94A3B8" : "#64748B" },
            ]}
          >
            ¿Deseas responder ahora?
          </Text>

          <View style={styles.incomingActionsRow}>
            <TouchableOpacity
              style={[
                styles.incomingLaterBtn,
                { borderColor: isDark ? "#4B5563" : "#CBD5E1" },
              ]}
              onPress={() => handleDismissIncomingPrompt(incomingChat.id)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.incomingLaterBtnText,
                  { color: isDark ? "#94A3B8" : "#64748B" },
                ]}
              >
                Más tarde
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.incomingAcceptBtn}
              onPress={() => onSelectChat(incomingChat.id)}
              activeOpacity={0.8}
            >
              <Ionicons
                name="chatbubbles"
                size={16}
                color="#FFFFFF"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.incomingAcceptBtnText}>Responder</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

          </>
        }
      />

      {/* Modal Menú de Opciones por Chat (⋮) */}
      <Modal
        visible={Boolean(menuTargetChat)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setMenuTargetChat(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setMenuTargetChat(null)}
        >
          {menuTargetChat && (
            <View
              style={[
                styles.menuModalCard,
                { backgroundColor: isDark ? "#1F2937" : "#FFFFFF" },
              ]}
              onStartShouldSetResponder={() => true}
            >
              <Text style={[styles.menuModalTitle, { color: colors.text }]}>
                Opciones del chat
              </Text>

              {/* 1. Archivar / Desarchivar */}
              <TouchableOpacity
                style={styles.menuItemRow}
                onPress={() => {
                  const targetId = menuTargetChat.id;
                  setMenuTargetChat(null);
                  onToggleArchiveChat?.(targetId);
                }}
              >
                <Ionicons
                  name={
                    archivedChatIds.includes(menuTargetChat.id)
                      ? "arrow-up-circle-outline"
                      : "archive-outline"
                  }
                  size={20}
                  color="#FF8C00"
                />
                <Text style={[styles.menuItemText, { color: colors.text }]}>
                  {archivedChatIds.includes(menuTargetChat.id)
                    ? "Mover a activos"
                    : "Archivar chat"}
                </Text>
              </TouchableOpacity>

              {/* 2. Vaciar chat */}
              <TouchableOpacity
                style={styles.menuItemRow}
                onPress={() => {
                  const target = menuTargetChat;
                  setMenuTargetChat(null);
                  setConfirmClearChat(target);
                }}
              >
                <Ionicons name="broom-outline" size={20} color="#F59E0B" />
                <Text style={[styles.menuItemText, { color: colors.text }]}>
                  Vaciar chat
                </Text>
              </TouchableOpacity>

              {/* 3. Eliminar conversación (solo si el trabajo está finalizado) */}
              {(() => {
                const finalizado = isTrabajoFinalizado(menuTargetChat);
                return (
                  <TouchableOpacity
                    style={[
                      styles.menuItemRow,
                      !finalizado && { opacity: 0.55 },
                    ]}
                    onPress={() => {
                      const target = menuTargetChat;
                      setMenuTargetChat(null);
                      if (!finalizado) {
                        setLockedDeleteNotice(
                          "Solo podés eliminar la conversación cuando el trabajo asociado esté finalizado.",
                        );
                        return;
                      }
                      setConfirmDeleteChat(target);
                    }}
                  >
                    <Ionicons
                      name={
                        finalizado ? "trash-outline" : "lock-closed-outline"
                      }
                      size={20}
                      color={finalizado ? "#EF4444" : "#94A3B8"}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.menuItemText,
                          {
                            color: finalizado
                              ? "#EF4444"
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        Eliminar conversación
                      </Text>
                      {!finalizado && (
                        <Text style={styles.menuItemHint}>
                          Disponible al finalizar el trabajo
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })()}
            </View>
          )}
        </TouchableOpacity>
      </Modal>

      {/* Modal Confirmación Vaciar Chat */}
      <Modal
        visible={Boolean(confirmClearChat)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setConfirmClearChat(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.confirmCard,
              { backgroundColor: isDark ? "#1F2937" : "#FFFFFF" },
            ]}
          >
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              Vaciar chat
            </Text>
            <Text style={[styles.confirmBody, { color: colors.textSecondary }]}>
              ¿Querés vaciar los mensajes visibles de esta conversación? Esta
              acción ocultará los mensajes actuales en tu pantalla.
            </Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.confirmCancelBtn}
                onPress={() => setConfirmClearChat(null)}
              >
                <Text
                  style={[
                    styles.confirmCancelText,
                    { color: colors.textSecondary },
                  ]}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.confirmPrimaryBtn,
                  { backgroundColor: "#F59E0B" },
                ]}
                onPress={() => {
                  if (confirmClearChat) {
                    onClearChatMessages?.(confirmClearChat.id);
                  }
                  setConfirmClearChat(null);
                }}
              >
                <Text style={styles.confirmPrimaryText}>Vaciar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Confirmación Eliminar Conversación */}
      <Modal
        visible={Boolean(confirmDeleteChat)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setConfirmDeleteChat(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.confirmCard,
              { backgroundColor: isDark ? "#1F2937" : "#FFFFFF" },
            ]}
          >
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              Eliminar conversación
            </Text>
            <Text style={[styles.confirmBody, { color: colors.textSecondary }]}>
              El trabajo está finalizado. ¿Confirmás que querés eliminar esta
              conversación de tu bandeja?
            </Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.confirmCancelBtn}
                onPress={() => setConfirmDeleteChat(null)}
              >
                <Text
                  style={[
                    styles.confirmCancelText,
                    { color: colors.textSecondary },
                  ]}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.confirmPrimaryBtn,
                  { backgroundColor: "#EF4444" },
                ]}
                onPress={() => {
                  if (confirmDeleteChat) {
                    onDeleteChat?.(confirmDeleteChat.id);
                  }
                  setConfirmDeleteChat(null);
                }}
              >
                <Text style={styles.confirmPrimaryText}>Eliminar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Aviso cuando el trabajo sigue en curso */}
      <Modal
        visible={Boolean(lockedDeleteNotice)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setLockedDeleteNotice(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.confirmCard,
              { backgroundColor: isDark ? "#1F2937" : "#FFFFFF" },
            ]}
          >
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              Trabajo en curso
            </Text>
            <Text style={[styles.confirmBody, { color: colors.textSecondary }]}>
              {lockedDeleteNotice}
            </Text>
            <TouchableOpacity
              style={[
                styles.confirmPrimaryBtn,
                { backgroundColor: "#FF8C00", alignSelf: "flex-end" },
              ]}
              onPress={() => setLockedDeleteNotice(null)}
            >
              <Text style={styles.confirmPrimaryText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    paddingHorizontal: 4,
    marginBottom: 20,
    marginTop: 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  refreshIndicator: {
    marginLeft: 10,
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
    lineHeight: 20,
  },
  refreshErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  refreshErrorText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  refreshErrorAction: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#FF8C00",
  },
  filterTabsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  filterTabBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: "700",
  },
  incomingCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    marginBottom: 20,
  },
  incomingHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  incomingIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFE8D6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  incomingHeaderTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  closeIncomingBtn: {
    padding: 4,
    borderRadius: 12,
  },
  incomingBodyText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  incomingMessageSnippet: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  incomingMessageText: {
    fontSize: 13.5,
    fontStyle: "italic",
  },
  incomingQuestion: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 14,
  },
  incomingActionsRow: {
    flexDirection: "row",
    gap: 12,
  },
  incomingLaterBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  incomingLaterBtnText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  incomingAcceptBtn: {
    flex: 1.5,
    flexDirection: "row",
    backgroundColor: "#FF8C00",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  incomingAcceptBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  emptyStateCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255, 140, 0, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 24,
  },
  searchRedirectBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF8C00",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  searchRedirectBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14.5,
  },
  card: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  avatarContainer: {
    position: "relative",
    marginRight: 14,
  },
  unreadBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: "#FF8C00",
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
  },
  unreadText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  cardContent: {
    flex: 1,
    justifyContent: "center",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8,
  },
  name: {
    fontSize: 16,
    fontWeight: "700",
  },
  checkIcon: {
    marginLeft: 4,
  },
  topRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  timestamp: {
    fontSize: 12,
    fontWeight: "500",
  },
  moreMenuBtn: {
    padding: 2,
  },
  bottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  lastMessage: {
    fontSize: 14,
    flex: 1,
    marginRight: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  menuModalCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  menuModalTitle: {
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 6,
  },
  menuItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  menuItemText: {
    fontSize: 15,
    fontWeight: "600",
  },
  menuItemHint: {
    fontSize: 11.5,
    color: "#94A3B8",
    marginTop: 2,
  },
  confirmCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 18,
    padding: 20,
    gap: 12,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
  confirmBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  confirmActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 6,
  },
  confirmCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  confirmCancelText: {
    fontSize: 14,
    fontWeight: "600",
  },
  confirmPrimaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  confirmPrimaryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
