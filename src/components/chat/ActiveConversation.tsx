import AppAlertModal from "@/components/AppAlertModal";
import { Ionicons } from "@/components/ui/VectorIcons";
import UserAvatar from "@/components/UserAvatar";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useChatSocket } from "@/hooks/useChatSocket";
import { useIsFocused, useRouter } from "@/navigation/routerCompat";
import { apiClient } from "@/utils/api";
import {
  getCachedChatSuggestionsSync,
  readCachedChatSuggestions,
  writeCachedChatSuggestions,
} from "@/utils/chatSuggestionsCache";
import { renderPortal } from "@/utils/portal";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  buildGoogleCalendarUrl,
  formatPropuestaVisita,
  isAudioAttachment,
  isPropuestaVisita,
  parsePropuestaVisita,
  type ChatSession,
  type Message,
  type PropuestaVisitaData,
  type UserRole,
} from "../../types/chat";
import { analizarSeguridadMensaje } from "../../utils/security";
import { ChatMessagesErrorState, MessageThreadSkeleton } from "./ChatSkeletons";
import { IncomingCallModal } from "./IncomingCallModal";
import { OutgoingCallModal } from "./OutgoingCallModal";
import { VoiceNotePlayer } from "./VoiceNotePlayer";

const TypingDots = ({ color = "#FF8C00" }: { color?: string }) => {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const createAnim = (val: Animated.Value, delay: number) =>
      Animated.sequence([
        Animated.delay(delay),
        Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: -4,
              duration: 250,
              useNativeDriver: Platform.OS !== "web",
            }),
            Animated.timing(val, {
              toValue: 0,
              duration: 250,
              useNativeDriver: Platform.OS !== "web",
            }),
            Animated.delay(250),
          ]),
        ),
      ]);

    const anim1 = createAnim(dot1, 0);
    const anim2 = createAnim(dot2, 120);
    const anim3 = createAnim(dot3, 240);

    anim1.start();
    anim2.start();
    anim3.start();

    return () => {
      dot1.stopAnimation();
      dot2.stopAnimation();
      dot3.stopAnimation();
    };
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.typingDotsContainer}>
      <Animated.View
        style={[
          styles.typingDot,
          { backgroundColor: color, transform: [{ translateY: dot1 }] },
        ]}
      />
      <Animated.View
        style={[
          styles.typingDot,
          { backgroundColor: color, transform: [{ translateY: dot2 }] },
        ]}
      />
      <Animated.View
        style={[
          styles.typingDot,
          { backgroundColor: color, transform: [{ translateY: dot3 }] },
        ]}
      />
    </View>
  );
};

type ChatMessageItem = Message;

const INITIAL_VISIBLE_MESSAGES = 40;
const MESSAGES_PAGE_SIZE = 40;
// Refresco automático de sugerencias IA: como máximo una vez por minuto.
const SUGGESTIONS_REFRESH_THROTTLE_MS = 60_000;

const renderStatusTicks = (msg: ChatMessageItem, isCurrentUser: boolean) => {
  if (!isCurrentUser) return null;

  if (msg.leido || msg.status === "LEIDO") {
    return (
      <Ionicons
        name="checkmark-done"
        size={15}
        color="#FFFFFF"
        style={styles.tickIcon}
      />
    );
  }
  if (msg.status === "ENTREGADO") {
    return (
      <Ionicons
        name="checkmark-done"
        size={15}
        color="#FDE047"
        style={styles.tickIcon}
      />
    );
  }
  if (msg.status === "ENVIADO") {
    return (
      <Ionicons
        name="checkmark"
        size={15}
        color="#FDE047"
        style={styles.tickIcon}
      />
    );
  }
  if (msg.status === "ENVIANDO") {
    return (
      <Ionicons
        name="time-outline"
        size={13}
        color="#CBD5E1"
        style={styles.tickIcon}
      />
    );
  }

  return (
    <Ionicons
      name="checkmark-done"
      size={15}
      color="#FFFFFF"
      style={styles.tickIcon}
    />
  );
};

interface ChatMessageRowProps {
  msg: ChatMessageItem;
  isDark: boolean;
  colors: any;
  avatarUri?: string | null;
  otherName: string;
  effectiveRole: UserRole;
  currentUserId: string;
  onOpenImage: (uri: string | null) => void;
  onCoordinarVisita: () => void;
  onConfirmarVisita: (
    mensajeId: string,
    propuesta: PropuestaVisitaData,
  ) => void;
  onPedirReprogramacion: (
    mensajeId: string,
    propuesta: PropuestaVisitaData,
  ) => void;
  onAgregarCalendar: (propuesta: PropuestaVisitaData) => void;
}

const areMessageRowPropsEqual = (
  prev: ChatMessageRowProps,
  next: ChatMessageRowProps,
) =>
  prev.msg.id === next.msg.id &&
  prev.msg.text === next.msg.text &&
  prev.msg.adjunto_url === next.msg.adjunto_url &&
  prev.msg.timestamp === next.msg.timestamp &&
  prev.msg.leido === next.msg.leido &&
  prev.msg.status === next.msg.status &&
  prev.isDark === next.isDark &&
  prev.colors === next.colors &&
  prev.avatarUri === next.avatarUri &&
  prev.otherName === next.otherName &&
  prev.effectiveRole === next.effectiveRole &&
  prev.currentUserId === next.currentUserId &&
  prev.onOpenImage === next.onOpenImage &&
  prev.onCoordinarVisita === next.onCoordinarVisita &&
  prev.onConfirmarVisita === next.onConfirmarVisita &&
  prev.onPedirReprogramacion === next.onPedirReprogramacion &&
  prev.onAgregarCalendar === next.onAgregarCalendar;

const ChatMessageRow = React.memo(function ChatMessageRow({
  msg,
  isDark,
  colors,
  avatarUri,
  otherName,
  effectiveRole,
  currentUserId,
  onOpenImage,
  onCoordinarVisita,
  onConfirmarVisita,
  onPedirReprogramacion,
  onAgregarCalendar,
}: ChatMessageRowProps) {
  const handleConfirmarVisita = onConfirmarVisita;
  const handlePedirReprogramacion = onPedirReprogramacion;
  const handleAgregarGoogleCalendar = onAgregarCalendar;

              const isCallLog =
                typeof msg.text === "string" &&
                msg.text.startsWith("📞 Videollamada");
              if (isCallLog) {
                const isFinalizada = msg.text.includes("finalizada");
                return (
                  <View key={msg.id} style={styles.callSummaryRow}>
                    <View
                      style={[
                        styles.callSummaryBadge,
                        {
                          backgroundColor: isDark
                            ? "rgba(30, 41, 59, 0.9)"
                            : "#F1F5F9",
                          borderColor: isFinalizada
                            ? "rgba(0, 191, 165, 0.4)"
                            : "rgba(255, 140, 0, 0.35)",
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.callSummaryIconCircle,
                          {
                            backgroundColor: isFinalizada
                              ? "#00BFA5"
                              : "#FF8C00",
                          },
                        ]}
                      >
                        <Ionicons
                          name={isFinalizada ? "videocam" : "videocam-off"}
                          size={15}
                          color="#FFFFFF"
                        />
                      </View>
                      <View style={{ flexShrink: 1 }}>
                        <Text
                          style={[
                            styles.callSummaryTitle,
                            { color: isDark ? "#F1F5F9" : "#1E293B" },
                          ]}
                        >
                          {isFinalizada
                            ? "Videollamada de Diagnóstico"
                            : "Videollamada"}
                        </Text>
                        <Text style={styles.callSummarySubtitle}>
                          {msg.text.replace("📞 Videollamada ", "")}
                        </Text>
                        {isFinalizada && effectiveRole === "PROFESIONAL" && (
                          <TouchableOpacity
                            style={styles.callToActionBtn}
                            onPress={onCoordinarVisita}
                            activeOpacity={0.8}
                          >
                            <Ionicons
                              name="calendar"
                              size={13}
                              color="#FFFFFF"
                            />
                            <Text style={styles.callToActionText}>
                              Coordinar Visita Técnica
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.callSummaryTime}>
                        {msg.timestamp}
                      </Text>
                    </View>
                  </View>
                );
              }
              const isCurrentUser = msg.senderId === currentUserId;

              return (
                <View
                  key={msg.id}
                  style={[
                    styles.messageRow,
                    isCurrentUser
                      ? styles.messageRowRight
                      : styles.messageRowLeft,
                  ]}
                >
                  {!isCurrentUser && (
                    <UserAvatar
                      uri={avatarUri}
                      name={otherName}
                      size={30}
                      style={styles.bubbleAvatar}
                    />
                  )}

                  {isPropuestaVisita(msg.text) ? (
                    (() => {
                      const propuesta = parsePropuestaVisita(msg.text);
                      if (!propuesta) return null;
                      return (
                        <View
                          style={[
                            styles.propuestaCard,
                            {
                              backgroundColor: isDark ? "#1E293B" : "#FFFFFF",
                              borderColor: "#F59E0B",
                            },
                          ]}
                        >
                          <View style={styles.propuestaCardHeader}>
                            <View style={styles.propuestaIconCircle}>
                              <Ionicons
                                name="calendar"
                                size={18}
                                color="#FF8C00"
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  styles.propuestaTitle,
                                  { color: "#FF8C00" },
                                ]}
                              >
                                Visita Técnica & Presupuesto
                              </Text>
                              <Text style={styles.propuestaSubtitle}>
                                {isCurrentUser
                                  ? "Propuesta enviada por ti"
                                  : `Propuesta de ${otherName}`}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.propuestaBadge,
                                propuesta.estado === "ACEPTADA"
                                  ? styles.propuestaBadgeAceptada
                                  : propuesta.estado === "REPROGRAMAR"
                                    ? styles.propuestaBadgeReprogramar
                                    : styles.propuestaBadgePendiente,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.propuestaBadgeText,
                                  propuesta.estado === "ACEPTADA"
                                    ? styles.propuestaBadgeTextAceptada
                                    : propuesta.estado === "REPROGRAMAR"
                                      ? styles.propuestaBadgeTextReprogramar
                                      : styles.propuestaBadgeTextPendiente,
                                ]}
                              >
                                {propuesta.estado === "ACEPTADA"
                                  ? "Confirmada"
                                  : propuesta.estado === "REPROGRAMAR"
                                    ? "Reprogramar"
                                    : "Pendiente"}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.propuestaGrid}>
                            <View
                              style={[
                                styles.propuestaGridItem,
                                {
                                  backgroundColor: isDark
                                    ? "#111827"
                                    : "#F8FAFC",
                                },
                              ]}
                            >
                              <Ionicons
                                name="calendar-outline"
                                size={15}
                                color="#FF8C00"
                              />
                              <View>
                                <Text style={styles.propuestaLabel}>Fecha</Text>
                                <Text
                                  style={[
                                    styles.propuestaVal,
                                    { color: colors.text },
                                  ]}
                                >
                                  {propuesta.fecha}
                                </Text>
                              </View>
                            </View>

                            <View
                              style={[
                                styles.propuestaGridItem,
                                {
                                  backgroundColor: isDark
                                    ? "#111827"
                                    : "#F8FAFC",
                                },
                              ]}
                            >
                              <Ionicons
                                name="time-outline"
                                size={15}
                                color="#FF8C00"
                              />
                              <View>
                                <Text style={styles.propuestaLabel}>
                                  Horario
                                </Text>
                                <Text
                                  style={[
                                    styles.propuestaVal,
                                    { color: colors.text },
                                  ]}
                                >
                                  {propuesta.hora}
                                </Text>
                              </View>
                            </View>

                            <View
                              style={[
                                styles.propuestaGridItem,
                                {
                                  backgroundColor: isDark
                                    ? "#111827"
                                    : "#F8FAFC",
                                },
                              ]}
                            >
                              <Ionicons
                                name="cash-outline"
                                size={15}
                                color="#10B981"
                              />
                              <View>
                                <Text style={styles.propuestaLabel}>
                                  Presupuesto Est.
                                </Text>
                                <Text
                                  style={[
                                    styles.propuestaVal,
                                    { color: "#10B981", fontWeight: "700" },
                                  ]}
                                >
                                  {propuesta.presupuesto || "A convenir"}
                                </Text>
                              </View>
                            </View>

                            <View
                              style={[
                                styles.propuestaGridItem,
                                {
                                  backgroundColor: isDark
                                    ? "#111827"
                                    : "#F8FAFC",
                                },
                              ]}
                            >
                              <Ionicons
                                name="construct-outline"
                                size={15}
                                color="#283593"
                              />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.propuestaLabel}>
                                  Herramientas / Insumos
                                </Text>
                                <Text
                                  style={[
                                    styles.propuestaVal,
                                    { color: colors.text },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {propuesta.materiales ||
                                    "Herramientas estándar"}
                                </Text>
                              </View>
                            </View>
                          </View>

                          {Boolean(propuesta.nota) && (
                            <View style={styles.propuestaNotaBox}>
                              <Text style={styles.propuestaNotaTitle}>
                                Observaciones:
                              </Text>
                              <Text
                                style={[
                                  styles.propuestaNotaText,
                                  { color: colors.text },
                                ]}
                              >
                                {propuesta.nota}
                              </Text>
                            </View>
                          )}

                          {propuesta.estado === "PENDIENTE" ? (
                            !isCurrentUser ? (
                              <View style={styles.propuestaActionsRow}>
                                <TouchableOpacity
                                  style={styles.propuestaAcceptBtn}
                                  onPress={() =>
                                    handleConfirmarVisita(msg.id, propuesta)
                                  }
                                >
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={16}
                                    color="#FFFFFF"
                                  />
                                  <Text style={styles.propuestaAcceptBtnText}>
                                    Aceptar y Confirmar
                                  </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={styles.propuestaReprogramBtn}
                                  onPress={() =>
                                    handlePedirReprogramacion(msg.id, propuesta)
                                  }
                                >
                                  <Text
                                    style={styles.propuestaReprogramBtnText}
                                  >
                                    Pedir Cambio
                                  </Text>
                                </TouchableOpacity>
                              </View>
                            ) : (
                              <Text style={styles.propuestaWaitText}>
                                Esperando respuesta de {otherName}...
                              </Text>
                            )
                          ) : propuesta.estado === "ACEPTADA" ? (
                            <View style={styles.propuestaConfirmedContainer}>
                              <View style={styles.propuestaConfirmedBanner}>
                                <Ionicons
                                  name="checkmark-done"
                                  size={16}
                                  color="#10B981"
                                />
                                <Text style={styles.propuestaConfirmedText}>
                                  Visita confirmada por ambas partes
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={styles.googleCalendarBtn}
                                onPress={() =>
                                  handleAgregarGoogleCalendar(propuesta)
                                }
                                activeOpacity={0.8}
                              >
                                <Ionicons
                                  name="calendar"
                                  size={15}
                                  color="#FF8C00"
                                />
                                <Text style={styles.googleCalendarBtnText}>
                                  Agregar a Google Calendar
                                </Text>
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <View style={styles.propuestaReprogramBanner}>
                              <Ionicons
                                name="refresh"
                                size={16}
                                color="#3B82F6"
                              />
                              <Text style={styles.propuestaReprogramText}>
                                Reprogramación solicitada en la conversación
                              </Text>
                            </View>
                          )}

                          <View style={styles.bubbleFooter}>
                            <Text
                              style={[
                                styles.timeText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {msg.timestamp}
                            </Text>
                            {isCurrentUser && (
                              <Ionicons
                                name={
                                  msg.status === "LEIDO" || msg.leido
                                    ? "checkmark-done"
                                    : msg.status === "ENTREGADO"
                                      ? "checkmark-done-outline"
                                      : "checkmark-outline"
                                }
                                size={14}
                                color={
                                  msg.status === "LEIDO" || msg.leido
                                    ? "#FF8C00"
                                    : "#94A3B8"
                                }
                                style={styles.tickIcon}
                              />
                            )}
                          </View>
                        </View>
                      );
                    })()
                  ) : (
                    <View
                      style={[
                        styles.bubble,
                        isCurrentUser
                          ? styles.bubbleUser
                          : [
                              styles.bubbleOther,
                              {
                                backgroundColor: colors.backgroundElement,
                                borderColor: isDark ? "#374151" : "#F1F5F9",
                              },
                            ],
                      ]}
                    >
                      {isAudioAttachment(msg.adjunto_url, msg.text) ? (
                        <VoiceNotePlayer
                          audioUrl={msg.adjunto_url || ""}
                          isCurrentUser={isCurrentUser}
                          isDark={isDark}
                        />
                      ) : Boolean(msg.adjunto_url) ? (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => onOpenImage(msg.adjunto_url || null)}
                          {...(Platform.OS === "web"
                            ? {
                                onClick: (e: any) => {
                                  e?.stopPropagation?.();
                                  onOpenImage(msg.adjunto_url || null);
                                },
                              }
                            : {})}
                          style={styles.attachedImageContainer}
                          accessible={true}
                          accessibilityLabel="Ver foto adjunta en pantalla completa"
                        >
                          <Image
                            source={{ uri: msg.adjunto_url || "" }}
                            style={styles.attachedImage}
                            resizeMode="cover"
                          />
                          <View style={styles.imageOverlayBadge}>
                            <Ionicons name="expand" size={13} color="#FFFFFF" />
                            <Text style={styles.imageOverlayText}>
                              Ver foto
                            </Text>
                          </View>
                        </TouchableOpacity>
                      ) : null}

                      {Boolean(msg.text) &&
                        !isAudioAttachment(msg.adjunto_url, msg.text) && (
                          <View>
                            <Text
                              style={[
                                styles.messageText,
                                {
                                  color: isCurrentUser
                                    ? "#FFFFFF"
                                    : isDark
                                      ? "#FDFCF4"
                                      : "#283593",
                                },
                              ]}
                            >
                              {msg.text}
                            </Text>

                            {(() => {
                              const riesgo = analizarSeguridadMensaje(msg.text);
                              if (riesgo.esRiesgoso) {
                                return (
                                  <View
                                    style={[
                                      styles.msgSecurityWarning,
                                      isCurrentUser
                                        ? styles.msgSecurityWarningUser
                                        : isDark
                                          ? styles.msgSecurityWarningDark
                                          : styles.msgSecurityWarningLight,
                                    ]}
                                  >
                                    <Ionicons
                                      name="warning-outline"
                                      size={13}
                                      color={
                                        isCurrentUser ? "#FFFFFF" : "#D97706"
                                      }
                                      style={{ marginTop: 1 }}
                                    />
                                    <View style={{ flex: 1 }}>
                                      <Text
                                        style={[
                                          styles.msgSecurityWarningTitle,
                                          {
                                            color: isCurrentUser
                                              ? "#FFFFFF"
                                              : isDark
                                                ? "#FCD34D"
                                                : "#92400E",
                                          },
                                        ]}
                                      >
                                        Aviso de seguridad:
                                      </Text>
                                      <Text
                                        style={[
                                          styles.msgSecurityWarningText,
                                          {
                                            color: isCurrentUser
                                              ? "rgba(255,255,255,0.9)"
                                              : isDark
                                                ? "#FDE68A"
                                                : "#78350F",
                                          },
                                        ]}
                                      >
                                        {riesgo.mensaje} Recuerda mantener pagos
                                        y acuerdos en ExpertoYa para contar con
                                        la Garantía Escrow.
                                      </Text>
                                    </View>
                                  </View>
                                );
                              }
                              return null;
                            })()}
                          </View>
                        )}

                      <View style={styles.bubbleFooter}>
                        <Text
                          style={[
                            styles.timeText,
                            {
                              color: isCurrentUser
                                ? "rgba(255,255,255,0.85)"
                                : isDark
                                  ? "#9CA3AF"
                                  : "#94A3B8",
                            },
                          ]}
                        >
                          {msg.timestamp}
                        </Text>
                        {renderStatusTicks(msg, isCurrentUser)}
                      </View>
                    </View>
                  )}
                </View>
              );
}, areMessageRowPropsEqual);

interface Props {
  chat: ChatSession;
  activeRole: UserRole;
  colors: any;
  isDark?: boolean;
  clearedAt?: number;
  onBack: () => void;
  onSendMessage: (chatId: string, text: string) => void;
}

const getDefaultSuggestions = (role: UserRole) =>
  role === "CLIENTE"
    ? [
        "¿A qué hora podrías pasar a revisar?",
        "¿Qué repuestos o materiales necesitarías?",
        "¡Genial, te espero entonces! Muchas gracias.",
      ]
    : [
        "¡Genial, la espero entonces!",
        "Estoy en camino al domicilio 🚗",
        "Llego en aproximadamente 15 minutos.",
      ];

export const ActiveConversation: React.FC<Props> = ({
  chat,
  activeRole,
  colors,
  isDark = false,
  clearedAt,
  onBack,
  onSendMessage,
}) => {
  const [inputText, setInputText] = useState("");
  const [cargandoSugerencias, setCargandoSugerencias] =
    useState<boolean>(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isZoomed, setIsZoomed] = useState<boolean>(false);
  const [mostrarModalSeguridad, setMostrarModalSeguridad] =
    useState<boolean>(false);
  const messagesListRef = useRef<FlatList<ChatMessageItem>>(null);
  const [visibleMessagesCount, setVisibleMessagesCount] = useState(
    INITIAL_VISIBLE_MESSAGES,
  );
  const nearBottomRef = useRef(true);
  const previousLatestMessageIdRef = useRef<string | null>(null);
  const textInputRef = useRef<TextInput>(null);
  const [securityAlert, setSecurityAlert] = useState<{
    visible: boolean;
    title: string;
    message: string;
    pendingText: string;
  } | null>(null);
  const { voiceDictation, scaleFont } = useAccessibility();
  const { usuario, token } = useAuth();

  const isUserTheProfessional =
    usuario?.id && chat.client?.id
      ? usuario.id !== chat.client.id
      : activeRole === "PROFESIONAL";

  const otherPerson = isUserTheProfessional ? chat.client : chat.professional;
  const currentPerson = isUserTheProfessional ? chat.professional : chat.client;
  const effectiveRole: UserRole = isUserTheProfessional
    ? "PROFESIONAL"
    : "CLIENTE";

  const router = useRouter();
  const currentUserId = usuario?.id || currentPerson.id;
  const isConversationFocused = useIsFocused();

  // Arranca con la última caché en memoria (evita un parpadeo al reabrir).
  const [sugerencias, setSugerencias] = useState<string[]>(() => {
    const cached = getCachedChatSuggestionsSync(currentUserId, chat.id);
    return cached?.sugerencias ?? getDefaultSuggestions(effectiveRole);
  });

  // Sugerencias IA: caché por chat, throttle y guardas de foco/foreground.
  const appStateRef = useRef(AppState.currentState);
  const inputTextRef = useRef("");
  const suggestionsLoadedChatIdRef = useRef<string | null>(null);
  const suggestionsFetchInFlightRef = useRef(false);
  const lastSuggestionsFetchAtRef = useRef(0);
  const lastIncomingMessageForSuggestionsRef = useRef<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      appStateRef.current = state;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    inputTextRef.current = inputText.trim();
  }, [inputText]);

  const {
    mensajes: socketMensajes,
    cargando: cargandoSocket,
    actualizando: actualizandoHistorial,
    errorCarga,
    bloqueado: socketBloqueado,
    bloqueoInfo,
    estadoSolicitud,
    subiendoFoto,
    otroUsuarioEscribiendo,
    notificarEscribiendo,
    notificarDetuvoEscribiendo,
    enviarMensaje: enviarMensajeSocket,
    seleccionarYSubirFoto,
    subirNotaAudio,
    responderPropuesta,
    recargarHistorial,
    llamadaEntrante,
    llamadaSaliente,
    salaUrlActiva,
    iniciarVideollamada,
    aceptarVideollamada,
    rechazarVideollamada,
    cancelarLlamadaSaliente,
    setSalaUrlActiva,
  } = useChatSocket({
    solicitudId: chat.id,
    userId: currentUserId,
    token,
  });

  // Estados para Menú de Seguridad y Modales de Bloqueo / Denuncia en Mobile
  const [escrowBannerMinimizado, setEscrowBannerMinimizado] = useState(false);
  const [mostrarMenuOpciones, setMostrarMenuOpciones] = useState(false);
  const [mostrarModalBloqueo, setMostrarModalBloqueo] = useState(false);
  const [motivoBloqueo, setMotivoBloqueo] = useState(
    "Trato inadecuado o irrespetuoso",
  );
  const [detalleBloqueo, setDetalleBloqueo] = useState("");
  const [bloqueando, setBloqueando] = useState(false);

  const [mostrarModalDenuncia, setMostrarModalDenuncia] = useState(false);
  const [tipoMotivoDenuncia, setTipoMotivoDenuncia] = useState(
    "PAGO_FUERA_PLATAFORMA",
  );
  const [detalleDenuncia, setDetalleDenuncia] = useState("");
  const [bloquearAlDenunciar, setBloquearAlDenunciar] = useState(true);
  const [denunciando, setDenunciando] = useState(false);

  const handleBloquearUsuario = async () => {
    if (!motivoBloqueo.trim()) {
      Alert.alert(
        "Campo requerido",
        "Por favor selecciona un motivo para el bloqueo.",
      );
      return;
    }
    setBloqueando(true);
    try {
      const motivoFinal = detalleBloqueo.trim()
        ? `${motivoBloqueo}: ${detalleBloqueo.trim()}`
        : motivoBloqueo;

      const res = await apiClient(`/api/chat/${chat.id}/bloquear`, {
        method: "POST",
        body: JSON.stringify({ motivo: motivoFinal, denunciar: false }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Error al procesar el bloqueo");
      }

      setMostrarModalBloqueo(false);
      setDetalleBloqueo("");
      Alert.alert(
        "Usuario Bloqueado",
        "Se ha bloqueado la comunicación y videollamadas con este usuario. La solicitud ha sido cerrada.",
      );
      recargarHistorial();
    } catch (err: any) {
      Alert.alert("Error", err.message || "No se pudo completar el bloqueo");
    } finally {
      setBloqueando(false);
    }
  };

  const handleDenunciarUsuario = async () => {
    if (!detalleDenuncia.trim()) {
      Alert.alert(
        "Campo requerido",
        "Por favor describe los detalles de la denuncia.",
      );
      return;
    }
    setDenunciando(true);
    try {
      const res = await apiClient(`/api/reportes/crear`, {
        method: "POST",
        body: JSON.stringify({
          denunciado_id: otherPerson.id,
          solicitud_id: chat.id,
          tipo_motivo: tipoMotivoDenuncia,
          descripcion: detalleDenuncia.trim(),
          bloquear: bloquearAlDenunciar,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Error al registrar la denuncia");
      }

      setMostrarModalDenuncia(false);
      setDetalleDenuncia("");
      Alert.alert(
        "Denuncia Enviada",
        "Tu denuncia fue remitida a la bandeja de auditoría del Administrador para su resolución disciplinaria.",
      );
      if (bloquearAlDenunciar) {
        recargarHistorial();
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "No se pudo enviar la denuncia");
    } finally {
      setDenunciando(false);
    }
  };

  useEffect(() => {
    if (salaUrlActiva && chat.id) {
      router.push({
        pathname: "/call/[id]" as any,
        params: {
          id: chat.id,
          roomUrl: encodeURIComponent(salaUrlActiva),
          otherName: otherPerson.name,
          otherAvatar:
            typeof otherPerson.avatar === "string" ? otherPerson.avatar : "",
          role: effectiveRole,
        },
      });
      setSalaUrlActiva(null);
    }
  }, [
    salaUrlActiva,
    chat.id,
    otherPerson,
    effectiveRole,
    router,
    setSalaUrlActiva,
  ]);

  const [grabandoAudio, setGrabandoAudio] = useState(false);
  const [segundosGrabacion, setSegundosGrabacion] = useState(0);
  const timerGrabacionRef = useRef<any>(null);
  const webMediaRecorderRef = useRef<any>(null);
  const webAudioChunksRef = useRef<any[]>([]);
  const nativeRecorderRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (timerGrabacionRef.current) clearInterval(timerGrabacionRef.current);
      if (
        webMediaRecorderRef.current &&
        webMediaRecorderRef.current.state !== "inactive"
      ) {
        webMediaRecorderRef.current.stream
          ?.getTracks?.()
          .forEach((t: any) => t.stop());
      }
    };
  }, []);

  const iniciarGrabacionAudio = async () => {
    if (estaBloqueado) {
      Alert.alert(
        "Chat Cerrado",
        "No se pueden enviar mensajes de voz en este estado.",
      );
      return;
    }

    try {
      if (Platform.OS === "web") {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          Alert.alert(
            "No soportado",
            "Tu navegador no soporta captura de audio directa.",
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        const mediaRecorder = new (window as any).MediaRecorder(stream);
        webMediaRecorderRef.current = mediaRecorder;
        webAudioChunksRef.current = [];

        mediaRecorder.ondataavailable = (e: any) => {
          if (e.data && e.data.size > 0) {
            webAudioChunksRef.current.push(e.data);
          }
        };

        mediaRecorder.start();
        setGrabandoAudio(true);
        setSegundosGrabacion(0);
        timerGrabacionRef.current = setInterval(() => {
          setSegundosGrabacion((prev) => prev + 1);
        }, 1000);
      } else {
        const {
          NativeAudioRecorder,
          requestRecordingPermissionsAsync,
        } = require("@/utils/audioCompat");
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            "Permiso requerido",
            "Se requiere acceso al micrófono para grabar notas de voz.",
          );
          return;
        }

        const recorder = new NativeAudioRecorder();
        await recorder.prepareToRecordAsync();
        await recorder.record();
        nativeRecorderRef.current = recorder;

        setGrabandoAudio(true);
        setSegundosGrabacion(0);
        timerGrabacionRef.current = setInterval(() => {
          setSegundosGrabacion((prev) => prev + 1);
        }, 1000);
      }
    } catch (err: any) {
      console.error("Error al iniciar grabación de audio:", err);
      Alert.alert(
        "Micrófono",
        err?.message || "No se pudo acceder al micrófono.",
      );
      setGrabandoAudio(false);
      if (timerGrabacionRef.current) clearInterval(timerGrabacionRef.current);
    }
  };

  const detenerYEnviarAudio = async () => {
    if (timerGrabacionRef.current) clearInterval(timerGrabacionRef.current);
    const duracionFinal = segundosGrabacion;
    setGrabandoAudio(false);
    setSegundosGrabacion(0);

    try {
      if (Platform.OS === "web") {
        const recorder = webMediaRecorderRef.current;
        if (!recorder || recorder.state === "inactive") return;

        recorder.onstop = () => {
          const mimeType = recorder.mimeType || "audio/webm";
          const audioBlob = new Blob(webAudioChunksRef.current, {
            type: mimeType,
          });
          subirNotaAudio(audioBlob, duracionFinal);

          recorder.stream?.getTracks?.().forEach((track: any) => track.stop());
          webMediaRecorderRef.current = null;
          webAudioChunksRef.current = [];
        };

        recorder.stop();
      } else {
        const recorder = nativeRecorderRef.current;
        if (!recorder) return;
        await recorder.stop();
        const uri = recorder.uri;
        if (uri) {
          await subirNotaAudio(uri, duracionFinal);
        }
        nativeRecorderRef.current = null;
      }
    } catch (err: any) {
      console.error("Error al detener y enviar audio:", err);
      Alert.alert("Error", "No se pudo procesar la nota de voz.");
    }
  };

  const cancelarGrabacionAudio = () => {
    if (timerGrabacionRef.current) clearInterval(timerGrabacionRef.current);
    if (Platform.OS === "web") {
      if (webMediaRecorderRef.current) {
        webMediaRecorderRef.current.onstop = null;
        if (webMediaRecorderRef.current.state !== "inactive") {
          webMediaRecorderRef.current.stop();
        }
        webMediaRecorderRef.current.stream
          ?.getTracks?.()
          .forEach((track: any) => track.stop());
        webMediaRecorderRef.current = null;
      }
      webAudioChunksRef.current = [];
    } else {
      if (nativeRecorderRef.current) {
        try {
          nativeRecorderRef.current.stop();
        } catch (_) {}
        nativeRecorderRef.current = null;
      }
    }
    setGrabandoAudio(false);
    setSegundosGrabacion(0);
  };

  const estaBloqueado =
    socketBloqueado ||
    estadoSolicitud === "FINALIZADO" ||
    estadoSolicitud === "DISPUTA" ||
    estadoSolicitud === "BLOQUEADO" ||
    chat.status === "COMPLETADO";

  // Las sugerencias IA no aplican a chats cerrados/cancelados/bloqueados.
  const sugerenciasDeshabilitadas =
    estaBloqueado || estadoSolicitud === "CANCELADO";

  const [variacion, setVariacion] = useState(0);

  const cargarSugerencias = useCallback(
    async (vOffset?: number) => {
      if (
        !chat.id ||
        sugerenciasDeshabilitadas ||
        suggestionsFetchInFlightRef.current
      ) {
        return;
      }

      const v = typeof vOffset === "number" ? vOffset : variacion;
      suggestionsFetchInFlightRef.current = true;
      lastSuggestionsFetchAtRef.current = Date.now();
      setCargandoSugerencias(true);

      try {
        const res = await apiClient(
          `/api/chat/${chat.id}/sugerencias-ia?variacion=${v}`,
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.sugerencias) && data.sugerencias.length > 0) {
            setSugerencias(data.sugerencias);
            void writeCachedChatSuggestions(
              currentUserId,
              chat.id,
              data.sugerencias,
              v,
            );
          }
        }
      } catch (err: any) {
        console.warn("Error al cargar sugerencias en móvil:", err?.message);
      } finally {
        suggestionsFetchInFlightRef.current = false;
        setCargandoSugerencias(false);
      }
    },
    [chat.id, currentUserId, sugerenciasDeshabilitadas, variacion],
  );

  // El usuario puede pedir nuevas sugerencias manualmente; no aplica throttle.
  const solicitarNuevasSugerencias = useCallback(() => {
    if (sugerenciasDeshabilitadas) return;
    const nextVar = variacion + 1;
    setVariacion(nextVar);
    void cargarSugerencias(nextVar);
  }, [cargarSugerencias, sugerenciasDeshabilitadas, variacion]);

  // Al cambiar de conversación, descartar el estado y los contadores previos.
  useEffect(() => {
    suggestionsLoadedChatIdRef.current = null;
    lastIncomingMessageForSuggestionsRef.current = null;
    lastSuggestionsFetchAtRef.current = 0;

    const cached = getCachedChatSuggestionsSync(currentUserId, chat.id);
    setSugerencias(cached?.sugerencias ?? getDefaultSuggestions(effectiveRole));
    setVariacion(cached?.variacion ?? 0);
  }, [chat.id, currentUserId, effectiveRole]);

  // Carga única al abrir: usar caché si existe; si no, pedir una sola vez.
  useEffect(() => {
    if (sugerenciasDeshabilitadas) return;
    if (cargandoSocket) return;
    if (!chat.id) return;
    if (suggestionsLoadedChatIdRef.current === chat.id) return;

    suggestionsLoadedChatIdRef.current = chat.id;
    let cancelled = false;

    const hydrate = async () => {
      const cached = await readCachedChatSuggestions(currentUserId, chat.id);
      if (cancelled) return;

      if (cached) {
        setSugerencias(cached.sugerencias);
        setVariacion(cached.variacion);
        // La caché cuenta como última actualización: evita refrescos
        // automáticos apenas se abre la conversación.
        lastSuggestionsFetchAtRef.current = Date.now();
        return;
      }

      await cargarSugerencias(0);
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    cargandoSocket,
    cargarSugerencias,
    chat.id,
    currentUserId,
    sugerenciasDeshabilitadas,
  ]);

  // Refresco automático acotado: solo mensajes ajenos, app en primer plano,
  // pantalla enfocada, sin texto en el input y como máximo cada 60 s.
  useEffect(() => {
    if (socketMensajes.length === 0) return;

    const lastMessage = socketMensajes[socketMensajes.length - 1];
    const lastMessageId = lastMessage?.id;
    if (!lastMessageId) return;

    if (lastIncomingMessageForSuggestionsRef.current === null) {
      lastIncomingMessageForSuggestionsRef.current = lastMessageId;
      return;
    }
    if (lastIncomingMessageForSuggestionsRef.current === lastMessageId) return;
    lastIncomingMessageForSuggestionsRef.current = lastMessageId;

    if (suggestionsLoadedChatIdRef.current !== chat.id) return;
    if (sugerenciasDeshabilitadas) return;
    if (String(lastMessage.remitente_id) === String(currentUserId)) return;
    if (inputTextRef.current.length > 0) return;
    if (!isConversationFocused) return;
    if (appStateRef.current !== "active") return;
    if (
      Date.now() - lastSuggestionsFetchAtRef.current <
      SUGGESTIONS_REFRESH_THROTTLE_MS
    ) {
      return;
    }

    solicitarNuevasSugerencias();
  }, [
    chat.id,
    currentUserId,
    isConversationFocused,
    socketMensajes,
    solicitarNuevasSugerencias,
    sugerenciasDeshabilitadas,
  ]);

  const handleRefreshSuggestions = () => {
    solicitarNuevasSugerencias();
  };

  const [mostrarModalPropuesta, setMostrarModalPropuesta] = useState(false);
  const [formPropuesta, setFormPropuesta] = useState<{
    fecha: string;
    hora: string;
    presupuesto: string;
    materiales: string;
    nota: string;
  }>({
    fecha: new Date(Date.now() + 86400000).toISOString().split("T")[0],
    hora: "14:00 a 16:00 hs",
    presupuesto: chat.escrowAmount || "",
    materiales: "",
    nota: "",
  });

  const handleEnviarPropuesta = () => {
    if (!formPropuesta.fecha || !formPropuesta.hora) {
      Alert.alert(
        "Datos requeridos",
        "Por favor ingresa la fecha y el horario estimado.",
      );
      return;
    }
    const payload = formatPropuestaVisita({
      fecha: formPropuesta.fecha,
      hora: formPropuesta.hora,
      presupuesto: formPropuesta.presupuesto.trim() || undefined,
      materiales: formPropuesta.materiales.trim() || undefined,
      nota: formPropuesta.nota.trim() || undefined,
      estado: "PENDIENTE",
    });
    enviarMensajeSocket(payload);
    setMostrarModalPropuesta(false);
    setFormPropuesta({
      fecha: new Date(Date.now() + 86400000).toISOString().split("T")[0],
      hora: "14:00 a 16:00 hs",
      presupuesto: chat.escrowAmount || "",
      materiales: "",
      nota: "",
    });
  };

  const handleAgregarGoogleCalendar = useCallback(
    (propuesta: PropuestaVisitaData) => {
      const url = buildGoogleCalendarUrl(
        propuesta,
        otherPerson.name,
        otherPerson.profession,
      );
      if (Platform.OS === "web") {
        if (typeof window !== "undefined") {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      } else {
        Linking.openURL(url).catch((err) => {
          console.warn("Error al abrir Google Calendar:", err);
          Alert.alert("Error", "No se pudo abrir Google Calendar.");
        });
      }
    },
    [otherPerson.name, otherPerson.profession],
  );

  const handleConfirmarVisita = useCallback(
    async (mensajeId: string, propuesta: PropuestaVisitaData) => {
      const confirmText = `✅ ¡Visita técnica confirmada! Acordamos para el ${propuesta.fecha} (${propuesta.hora}). Presupuesto acordado: ${propuesta.presupuesto || "A convenir"}.`;
      await responderPropuesta(mensajeId, "ACEPTADA", confirmText);
      Alert.alert(
        "¡Visita Confirmada!",
        `La visita técnica fue confirmada para el ${propuesta.fecha} (${propuesta.hora}). ¿Deseas agregar el recordatorio a tu Google Calendar?`,
        [
          { text: "Más tarde", style: "cancel" },
          {
            text: "📅 Agregar a Calendar",
            onPress: () => handleAgregarGoogleCalendar(propuesta),
          },
        ],
      );
    },
    [handleAgregarGoogleCalendar, responderPropuesta],
  );

  const handlePedirReprogramacion = useCallback(
    async (mensajeId: string, propuesta: PropuestaVisitaData) => {
      const reprogramText = `🔄 Hola, he visto la propuesta para el ${propuesta.fecha} (${propuesta.hora}), pero necesitaría coordinar otro horario si es posible.`;
      await responderPropuesta(mensajeId, "REPROGRAMAR", reprogramText);
    },
    [responderPropuesta],
  );

  const mensajesFiltrados = useMemo(() => {
    if (!clearedAt) return socketMensajes;
    return socketMensajes.filter((sm) => {
      const msgTime = sm.enviado_en ? new Date(sm.enviado_en).getTime() : 0;
      return Number.isNaN(msgTime) || msgTime > clearedAt;
    });
  }, [clearedAt, socketMensajes]);

  const listaMensajes = useMemo<ChatMessageItem[]>(() => {
    if (mensajesFiltrados.length > 0) {
      return mensajesFiltrados.map((sm) => ({
        id: sm.id,
        senderId: sm.remitente_id,
        text: sm.contenido,
        adjunto_url: sm.adjunto_url,
        timestamp: new Date(sm.enviado_en).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        leido: sm.leido,
        status: sm.status,
      }));
    }
    return clearedAt ? [] : chat.messages || [];
  }, [clearedAt, chat.messages, mensajesFiltrados]);

  const hasVisibleMessages = listaMensajes.length > 0;
  const isInitialLoading = cargandoSocket && !hasVisibleMessages;
  const isRefreshing = actualizandoHistorial && hasVisibleMessages;
  const hasLoadError = Boolean(errorCarga) && !hasVisibleMessages;

  // La FlatList invertida necesita el mensaje más nuevo en el índice 0.
  const reversedMessages = useMemo(
    () => [...listaMensajes].reverse(),
    [listaMensajes],
  );

  // Carga progresiva: primero los últimos 40 y el resto bajo demanda.
  const visibleMessages = useMemo(
    () => reversedMessages.slice(0, visibleMessagesCount),
    [reversedMessages, visibleMessagesCount],
  );

  const latestMessageId =
    listaMensajes.length > 0
      ? listaMensajes[listaMensajes.length - 1].id
      : null;

  useEffect(() => {
    setVisibleMessagesCount(INITIAL_VISIBLE_MESSAGES);
    nearBottomRef.current = true;
  }, [chat.id]);

  useEffect(() => {
    const previous = previousLatestMessageIdRef.current;
    previousLatestMessageIdRef.current = latestMessageId;

    if (
      previous &&
      latestMessageId &&
      previous !== latestMessageId &&
      nearBottomRef.current
    ) {
      requestAnimationFrame(() => {
        messagesListRef.current?.scrollToOffset({ offset: 0, animated: true });
      });
    }
  }, [latestMessageId]);

  const handleMessagesScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      nearBottomRef.current = event.nativeEvent.contentOffset.y <= 120;
    },
    [],
  );

  const handleContentSizeChange = useCallback(() => {
    if (!nearBottomRef.current) return;
    messagesListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const handleLoadOlderMessages = useCallback(() => {
    setVisibleMessagesCount((prev) =>
      prev >= reversedMessages.length
        ? prev
        : Math.min(prev + MESSAGES_PAGE_SIZE, reversedMessages.length),
    );
  }, [reversedMessages.length]);

  const messageKeyExtractor = useCallback(
    (item: ChatMessageItem) => item.id,
    [],
  );

  const avatarUri =
    typeof otherPerson.avatar === "string" && otherPerson.avatar.trim() !== ""
      ? otherPerson.avatar
      : null;

  const handleOpenImage = useCallback((uri: string | null) => {
    setSelectedImage(uri);
    setIsZoomed(false);
  }, []);

  const handleOpenVisitaModal = useCallback(() => {
    setMostrarModalPropuesta(true);
  }, []);

  const renderMessageItem = useCallback(
    ({ item }: { item: ChatMessageItem }) => (
      <ChatMessageRow
        msg={item}
        isDark={isDark}
        colors={colors}
        avatarUri={avatarUri}
        otherName={otherPerson.name}
        effectiveRole={effectiveRole}
        currentUserId={currentUserId}
        onOpenImage={handleOpenImage}
        onCoordinarVisita={handleOpenVisitaModal}
        onConfirmarVisita={handleConfirmarVisita}
        onPedirReprogramacion={handlePedirReprogramacion}
        onAgregarCalendar={handleAgregarGoogleCalendar}
      />
    ),
    [
      avatarUri,
      colors,
      currentUserId,
      effectiveRole,
      handleAgregarGoogleCalendar,
      handleConfirmarVisita,
      handleOpenImage,
      handleOpenVisitaModal,
      handlePedirReprogramacion,
      isDark,
      otherPerson.name,
    ],
  );

  const handleSend = () => {
    if (!inputText.trim() || estaBloqueado) return;

    notificarDetuvoEscribiendo();

    const riesgo = analizarSeguridadMensaje(inputText);
    if (riesgo.esRiesgoso) {
      setSecurityAlert({
        visible: true,
        title: riesgo.titulo,
        message: `${riesgo.mensaje}\n\n${riesgo.consejo}\n\n¿Deseas enviar el mensaje de todos modos? Recuerda que los acuerdos y pagos fuera de ExpertoYa pierden la Garantía de Pago Protegido (Escrow).`,
        pendingText: inputText.trim(),
      });
      return;
    }

    ejecutarEnvio(inputText.trim());
  };

  const ejecutarEnvio = (texto: string) => {
    if (token && usuario) {
      enviarMensajeSocket(texto);
    } else {
      onSendMessage(chat.id, texto);
    }
    onSendMessage(chat.id, texto);

    setInputText("");
    setTimeout(() => {
      messagesListRef.current?.scrollToOffset({ offset: 0, animated: true });
    }, 100);
  };

  useEffect(() => {
    if (otroUsuarioEscribiendo) {
      setTimeout(() => {
        messagesListRef.current?.scrollToOffset({ offset: 0, animated: true });
      }, 100);
    }
  }, [otroUsuarioEscribiendo]);

  const handleCameraPress = () => {
    if (estaBloqueado) {
      Alert.alert(
        "Chat Cerrado",
        "No se pueden enviar fotografías en un trabajo finalizado o en disputa.",
      );
      return;
    }

    if (token && usuario) {
      seleccionarYSubirFoto();
    } else {
      Alert.alert(
        "Cámara",
        "Seleccionar foto del trabajo realizado para adjuntar.",
      );
    }
  };

  const handlePaymentPress = () => {
    router.push(`/pagos/${chat.id}`);
  };


  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "web" ? undefined : "padding"}
      keyboardVerticalOffset={0}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.backgroundElement,
            borderBottomColor: isDark ? "#374151" : "#F1F5F9",
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessible={true}
          accessibilityLabel="Volver al historial de chats"
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerProfile}>
          <UserAvatar
            uri={avatarUri}
            name={otherPerson.name}
            size={44}
            style={styles.headerAvatar}
          />
          <View style={styles.headerTextContainer}>
            <View style={styles.nameVerifiedRow}>
              <Text
                style={[styles.headerName, { color: colors.text }]}
                numberOfLines={1}
              >
                {otherPerson.name}
              </Text>
            </View>
            {otroUsuarioEscribiendo ? (
              <Text
                style={[
                  styles.headerProfession,
                  { color: "#FF8C00", fontWeight: "700" },
                ]}
                numberOfLines={1}
              >
                escribiendo...
              </Text>
            ) : (
              <Text
                style={[
                  styles.headerProfession,
                  { color: colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {otherPerson.profession}
              </Text>
            )}
          </View>
          {isRefreshing && (
            <ActivityIndicator
              size="small"
              color="#FF8C00"
              style={styles.headerRefreshIndicator}
            />
          )}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {!estaBloqueado && (
            <TouchableOpacity
              style={styles.videoButton}
              onPress={iniciarVideollamada}
              accessible={true}
              accessibilityLabel="Iniciar videollamada de diagnóstico visual"
              accessibilityRole="button"
            >
              <Ionicons name="videocam-outline" size={26} color="#00BFA5" />
            </TouchableOpacity>
          )}

          {/* Menú de Seguridad y Opciones ⋮ */}
          <TouchableOpacity
            style={styles.menuOpcionesBtn}
            onPress={() => setMostrarMenuOpciones(true)}
            accessible={true}
            accessibilityLabel="Opciones de seguridad y reporte"
            accessibilityRole="button"
          >
            <Ionicons
              name="ellipsis-vertical"
              size={22}
              color={isDark ? "#FDFCF4" : "#283593"}
            />
          </TouchableOpacity>
        </View>
      </View>

      {estaBloqueado && (
        <View
          style={[
            styles.blockedBanner,
            (estadoSolicitud === "BLOQUEADO" || socketBloqueado) && {
              backgroundColor: isDark ? "rgba(239, 68, 68, 0.15)" : "#FEE2E2",
              borderBottomColor: isDark ? "rgba(239, 68, 68, 0.3)" : "#FCA5A5",
            },
          ]}
        >
          <Ionicons
            name={
              estadoSolicitud === "BLOQUEADO" || socketBloqueado
                ? "ban"
                : "lock-closed"
            }
            size={18}
            color="#EF4444"
          />
          <Text
            style={[
              styles.blockedBannerText,
              (estadoSolicitud === "BLOQUEADO" || socketBloqueado) && {
                color: isDark ? "#FCA5A5" : "#991B1B",
              },
            ]}
          >
            {estadoSolicitud === "BLOQUEADO" || socketBloqueado
              ? bloqueoInfo?.es_bloqueador
                ? "Has bloqueado a este usuario. La comunicación y videollamadas han sido deshabilitadas."
                : "Esta conversación ha sido bloqueada. La comunicación y videollamadas han sido deshabilitadas."
              : `Chat cerrado. La solicitud se encuentra en estado ${estadoSolicitud || chat.status}.`}
          </Text>
          <TouchableOpacity
            onPress={() => setMostrarModalDenuncia(true)}
            style={{ paddingHorizontal: 6, paddingVertical: 2 }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: "#EF4444",
                textDecorationLine: "underline",
              }}
            >
              Reportar
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {(() => {
        const hasEscrow = Boolean(
          chat.escrowAmount &&
          chat.escrowAmount !== "$0" &&
          chat.escrowAmount !== "0",
        );
        return (
          <View
            style={[
              styles.escrowBanner,
              {
                backgroundColor:
                  chat.escrowStatus === "RELEASED"
                    ? isDark
                      ? "rgba(16, 185, 129, 0.15)"
                      : "#ECFDF5"
                    : hasEscrow
                      ? isDark
                        ? "rgba(0, 191, 165, 0.15)"
                        : "#E8F8F5"
                      : isDark
                        ? "#1e293b"
                        : "#F0FDF4",
                borderColor:
                  chat.escrowStatus === "RELEASED"
                    ? isDark
                      ? "rgba(16, 185, 129, 0.3)"
                      : "#A7F3D0"
                    : hasEscrow
                      ? isDark
                        ? "rgba(0, 191, 165, 0.3)"
                        : "#B2DFDB"
                      : isDark
                        ? "#334155"
                        : "#BBF7D0",
              },
            ]}
          >
            <TouchableOpacity
              style={styles.escrowStatusRow}
              onPress={() => setEscrowBannerMinimizado((prev) => !prev)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={
                escrowBannerMinimizado
                  ? "Expandir información de custodia y pago"
                  : "Minimizar información de custodia y pago"
              }
            >
              <Ionicons
                name="shield-checkmark-outline"
                size={18}
                color={
                  chat.escrowStatus === "RELEASED"
                    ? "#10B981"
                    : hasEscrow
                      ? isDark
                        ? "#33EFA5"
                        : "#00BFA5"
                      : "#10B981"
                }
              />
              <Text
                style={[
                  styles.escrowText,
                  {
                    color:
                      chat.escrowStatus === "RELEASED"
                        ? "#10B981"
                        : hasEscrow
                          ? isDark
                            ? "#33EFA5"
                            : "#00897B"
                          : "#047857",
                  },
                ]}
                numberOfLines={1}
              >
                {chat.escrowStatus === "RELEASED"
                  ? `Fondos liberados (${chat.escrowAmount})`
                  : hasEscrow
                    ? `Fondos en custodia (${chat.escrowAmount})`
                    : "Garantía Escrow ExpertoYa"}
              </Text>
              <Ionicons
                name={escrowBannerMinimizado ? "chevron-down" : "chevron-up"}
                size={18}
                color={isDark ? "#94A3B8" : "#475569"}
              />
            </TouchableOpacity>

            {!escrowBannerMinimizado && (
              <View style={styles.escrowActionsRow}>
                <TouchableOpacity
                  onPress={() => setMostrarModalSeguridad(true)}
                  style={[
                    styles.securityTipsBtn,
                    {
                      backgroundColor: isDark
                        ? "rgba(245, 158, 11, 0.16)"
                        : "#FEF3C7",
                      borderColor: isDark
                        ? "rgba(251, 191, 36, 0.35)"
                        : "#F59E0B",
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="information-circle-outline"
                    size={16}
                    color={isDark ? "#FBBF24" : "#B45309"}
                  />
                  <Text
                    style={[
                      styles.securityTipsBtnText,
                      { color: isDark ? "#FBBF24" : "#92400E" },
                    ]}
                  >
                    Seguridad
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.releaseButton}
                  onPress={handlePaymentPress}
                  activeOpacity={0.85}
                  accessible={true}
                  accessibilityLabel="Gestionar el pago de la solicitud"
                >
                  <Text style={styles.releaseButtonText}>Gestionar pago</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        );
      })()}

      {errorCarga && hasVisibleMessages && (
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
            No se pudieron actualizar los mensajes.
          </Text>
          <TouchableOpacity
            onPress={() => {
              void recargarHistorial();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.refreshErrorAction}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      )}

      {isInitialLoading ? (
        <MessageThreadSkeleton colors={colors} isDark={isDark} />
      ) : hasLoadError ? (
        <ChatMessagesErrorState
          colors={colors}
          isDark={isDark}
          onRetry={() => {
            void recargarHistorial();
          }}
        />
      ) : (
        <View style={styles.messagesContainer}>
          {hasVisibleMessages ? (
            <FlatList
              ref={messagesListRef}
              data={visibleMessages}
              inverted
              keyExtractor={messageKeyExtractor}
              renderItem={renderMessageItem}
              style={styles.messagesContainer}
              contentContainerStyle={styles.messagesContent}
              keyboardShouldPersistTaps="handled"
              onEndReached={handleLoadOlderMessages}
              onEndReachedThreshold={0.25}
              onScroll={handleMessagesScroll}
              scrollEventThrottle={16}
              onContentSizeChange={handleContentSizeChange}
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={9}
              updateCellsBatchingPeriod={50}
              removeClippedSubviews={false}
            />
          ) : (
            <View style={styles.emptyConversationContainer}>
              <View style={styles.emptyConversationIconCircle}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={36}
                  color="#FF8C00"
                />
              </View>
              <Text
                style={[styles.emptyConversationTitle, { color: colors.text }]}
              >
                Comienza la conversación
              </Text>
              <Text
                style={[
                  styles.emptyConversationSubtitle,
                  { color: colors.textSecondary },
                ]}
              >
                {activeRole === "CLIENTE"
                  ? `Escribe tu mensaje a ${otherPerson.name} para coordinar los detalles del servicio.`
                  : `Inicia la respuesta para coordinar con ${otherPerson.name}.`}
              </Text>
            </View>
          )}

          {otroUsuarioEscribiendo && (
            <View style={[styles.messageRow, styles.messageRowLeft]}>
              <UserAvatar
                uri={avatarUri}
                name={otherPerson.name}
                size={30}
                style={styles.bubbleAvatar}
              />
              <View
                style={[
                  styles.bubble,
                  styles.bubbleOther,
                  styles.typingBubble,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: isDark ? "#374151" : "#F1F5F9",
                  },
                ]}
              >
                <TypingDots color="#FF8C00" />
              </View>
            </View>
          )}
        </View>
      )}

      {!estaBloqueado &&
        !isInitialLoading &&
        !hasLoadError &&
        sugerencias.length > 0 && (
        <View
          style={[
            styles.suggestionsContainer,
            {
              backgroundColor: isDark ? "#1A2234" : "#FFF7ED",
              borderTopColor: isDark ? "#374151" : "#FED7AA",
            },
          ]}
        >
          <View style={styles.suggestionsHeader}>
            <Ionicons name="sparkles" size={13} color="#FF8C00" />
            <Text style={styles.suggestionsLabel}>IA:</Text>
            <TouchableOpacity
              onPress={handleRefreshSuggestions}
              disabled={cargandoSugerencias}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.refreshSuggestionsButton}
            >
              {cargandoSugerencias ? (
                <ActivityIndicator size="small" color="#FF8C00" />
              ) : (
                <Ionicons name="reload" size={13} color="#FF8C00" />
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={styles.suggestionsScrollContent}
          >
            {sugerencias.map((sug, idx) => (
              <TouchableOpacity
                key={idx}
                style={[
                  styles.suggestionChip,
                  {
                    backgroundColor: isDark ? "#121826" : "#FFFFFF",
                    borderColor: isDark ? "#374151" : "#FFD8A8",
                  },
                ]}
                activeOpacity={0.7}
                onPress={() => {
                  setInputText(sug);
                  textInputRef.current?.focus();
                }}
              >
                <Text
                  style={[
                    styles.suggestionChipText,
                    { color: isDark ? "#F1F5F9" : "#334155" },
                  ]}
                >
                  {sug}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {!estaBloqueado &&
        Boolean(inputText.trim()) &&
        (() => {
          const riesgo = analizarSeguridadMensaje(inputText);
          if (!riesgo.esRiesgoso) return null;
          return (
            <View
              style={[
                styles.liveSecurityAlert,
                {
                  backgroundColor: isDark
                    ? "rgba(120, 53, 15, 0.3)"
                    : "#FFFBEB",
                  borderTopColor: isDark ? "#78350F" : "#FDE68A",
                },
              ]}
            >
              <Ionicons
                name="warning-outline"
                size={17}
                color="#D97706"
                style={{ marginTop: 1 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.liveSecurityAlertTitle,
                    { color: isDark ? "#FCD34D" : "#92400E" },
                  ]}
                >
                  ⚠️ {riesgo.titulo}
                </Text>
                <Text
                  style={[
                    styles.liveSecurityAlertText,
                    { color: isDark ? "#FDE68A" : "#78350F" },
                  ]}
                >
                  {riesgo.mensaje} {riesgo.consejo}
                </Text>
              </View>
            </View>
          );
        })()}

      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: estaBloqueado
              ? isDark
                ? "#1A202C"
                : "#F1F5F9"
              : colors.backgroundElement,
            borderTopColor: isDark ? "#374151" : "#F1F5F9",
          },
        ]}
      >
        {grabandoAudio ? (
          <View style={styles.recordingBar}>
            <View style={styles.recordingInfo}>
              <View style={styles.recordingDot} />
              <Text
                style={[
                  styles.recordingTimerText,
                  { color: isDark ? "#FFFFFF" : "#1E293B" },
                ]}
              >
                Grabando {Math.floor(segundosGrabacion / 60)}:
                {String(segundosGrabacion % 60).padStart(2, "0")}
              </Text>
            </View>
            <View style={styles.recordingActions}>
              <TouchableOpacity
                onPress={cancelarGrabacionAudio}
                style={styles.cancelRecordButton}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Cancelar grabación"
              >
                <Ionicons name="trash-outline" size={22} color="#EF4444" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={detenerYEnviarAudio}
                style={styles.sendRecordButton}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Enviar nota de voz"
              >
                <Ionicons name="send" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <TouchableOpacity
              style={styles.cameraButton}
              onPress={handleCameraPress}
              disabled={estaBloqueado || subiendoFoto}
              accessible={true}
              accessibilityLabel="Adjuntar fotografía"
            >
              {subiendoFoto ? (
                <ActivityIndicator size="small" color="#FF8C00" />
              ) : (
                <Ionicons
                  name="camera-outline"
                  size={24}
                  color={
                    estaBloqueado ? "#94A3B8" : isDark ? "#9CA3AF" : "#8A92A6"
                  }
                />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.calendarButton}
              onPress={() => setMostrarModalPropuesta(true)}
              disabled={estaBloqueado}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Coordinar Visita Técnica y Presupuesto"
            >
              <Ionicons name="calendar-outline" size={24} color="#FF8C00" />
            </TouchableOpacity>

            <TextInput
              ref={textInputRef}
              value={inputText}
              onChangeText={(text) => {
                setInputText(text);
                if (text.trim().length > 0) {
                  notificarEscribiendo();
                } else {
                  notificarDetuvoEscribiendo();
                }
              }}
              onBlur={() => notificarDetuvoEscribiendo()}
              placeholder={
                estaBloqueado
                  ? "Chat deshabilitado por estado finalizado"
                  : "Escribe un mensaje..."
              }
              placeholderTextColor={isDark ? "#6B7280" : "#94A3B8"}
              editable={!estaBloqueado}
              style={[
                styles.input,
                {
                  backgroundColor: estaBloqueado
                    ? isDark
                      ? "#111827"
                      : "#E2E8F0"
                    : isDark
                      ? "#121826"
                      : "#F8FAFC",
                  color: estaBloqueado ? "#94A3B8" : colors.text,
                  borderColor: isDark ? "#374151" : "#E2E8F0",
                  fontSize: scaleFont(15),
                },
              ]}
              returnKeyType="send"
              onSubmitEditing={handleSend}
            />

            <TouchableOpacity
              style={[
                styles.actionButton,
                estaBloqueado && {
                  backgroundColor: "#CBD5E1",
                  shadowOpacity: 0,
                },
              ]}
              onPress={() => {
                if (estaBloqueado) return;
                if (!inputText.trim()) {
                  iniciarGrabacionAudio();
                } else {
                  handleSend();
                }
              }}
              disabled={estaBloqueado}
              activeOpacity={0.8}
              accessible={true}
              accessibilityLabel={
                inputText.trim() ? "Enviar mensaje" : "Grabar mensaje de voz"
              }
            >
              <Ionicons
                name={inputText.trim() ? "send" : "mic"}
                size={20}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </>
        )}
      </View>

      {Boolean(selectedImage) &&
        (Platform.OS === "web" ? (
          renderPortal(
            <div
              id="image-lightbox-modal"
              style={{
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: "100vw",
                height: "100vh",
                backgroundColor: "rgba(0, 0, 0, 0.95)",
                backdropFilter: "blur(8px)",
                WebkitBackdropFilter: "blur(8px)",
                zIndex: 99999999,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "16px",
                boxSizing: "border-box",
              }}
              onClick={() => setSelectedImage(null)}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: "520px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 16px",
                  backgroundColor: "rgba(255, 255, 255, 0.15)",
                  borderRadius: "30px",
                  border: "1px solid rgba(255, 255, 255, 0.25)",
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.4)",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setIsZoomed((prev) => !prev)}
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.2)",
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "20px",
                    padding: "8px 16px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  {isZoomed ? "🔍 Ajustar" : "🔍 Zoom 2x"}
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  style={{
                    backgroundColor: "#EF4444",
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "20px",
                    padding: "8px 20px",
                    cursor: "pointer",
                    fontSize: "14px",
                    fontWeight: 700,
                    boxShadow: "0 2px 8px rgba(239, 68, 68, 0.5)",
                  }}
                >
                  ✕ Cerrar
                </button>
              </div>

              <div
                style={{
                  flex: 1,
                  width: "100%",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  overflow: "auto",
                  cursor: isZoomed ? "zoom-out" : "zoom-in",
                  padding: "16px",
                  boxSizing: "border-box",
                }}
                onClick={() => setIsZoomed((prev) => !prev)}
              >
                <img
                  src={selectedImage!}
                  alt="Adjunto en pantalla completa"
                  style={{
                    maxHeight: isZoomed ? "none" : "75vh",
                    maxWidth: isZoomed ? "none" : "92vw",
                    width: isZoomed ? "135vw" : "auto",
                    objectFit: "contain",
                    borderRadius: "12px",
                    boxShadow: "0 20px 45px rgba(0,0,0,0.7)",
                    transition: "all 0.2s ease",
                  }}
                />
              </div>

              <div
                style={{
                  padding: "8px",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.15)",
                    color: "#FFFFFF",
                    border: "1px solid rgba(255, 255, 255, 0.3)",
                    borderRadius: "20px",
                    padding: "8px 22px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  ✕ Toca aquí para cerrar
                </button>
              </div>
            </div>,
          )
        ) : (
          <Modal
            visible={Boolean(selectedImage)}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setSelectedImage(null)}
            statusBarTranslucent
          >
            <View style={styles.lightboxBackdrop}>
              <View style={styles.lightboxHeader}>
                <TouchableOpacity
                  onPress={() => setIsZoomed((prev) => !prev)}
                  style={styles.lightboxButton}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isZoomed ? "contract-outline" : "scan-outline"}
                    size={18}
                    color="#FFFFFF"
                  />
                  <Text style={styles.lightboxButtonText}>
                    {isZoomed ? "Ajustar" : "Zoom 2x"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setSelectedImage(null)}
                  style={[styles.lightboxButton, styles.lightboxCloseButton]}
                  activeOpacity={0.8}
                >
                  <Ionicons name="close" size={20} color="#FFFFFF" />
                  <Text
                    style={[styles.lightboxButtonText, { fontWeight: "700" }]}
                  >
                    Cerrar
                  </Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                contentContainerStyle={styles.lightboxImageScrollContent}
                maximumZoomScale={3}
                minimumZoomScale={1}
                centerContent
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => setIsZoomed((prev) => !prev)}
                >
                  <Image
                    source={{ uri: selectedImage || undefined }}
                    style={[
                      styles.lightboxFullImage,
                      isZoomed && styles.lightboxFullImageZoomed,
                    ]}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
              </ScrollView>

              <View style={styles.lightboxFooter}>
                <TouchableOpacity
                  onPress={() => setSelectedImage(null)}
                  style={styles.lightboxFooterCloseBtn}
                  activeOpacity={0.8}
                >
                  <Ionicons name="close-circle" size={16} color="#FFFFFF" />
                  <Text style={styles.lightboxFooterText}>
                    Toca aquí para cerrar
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        ))}

      <Modal
        visible={mostrarModalPropuesta}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setMostrarModalPropuesta(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalContainer,
              { backgroundColor: isDark ? "#1E293B" : "#FFFFFF" },
            ]}
          >
            <View style={styles.modalHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Ionicons name="calendar" size={20} color="#FF8C00" />
                <View>
                  <Text
                    style={[styles.modalHeaderTitle, { color: colors.text }]}
                  >
                    Coordinar Visita Técnica
                  </Text>
                  <Text style={styles.modalHeaderSubtitle}>
                    Propuesta formal en el chat
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setMostrarModalPropuesta(false)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalFieldLabel, { color: colors.text }]}>
                Fecha estimada (AAAA-MM-DD) *
              </Text>
              <TextInput
                value={formPropuesta.fecha}
                onChangeText={(text) =>
                  setFormPropuesta((prev) => ({ ...prev, fecha: text }))
                }
                placeholder="2026-10-28"
                placeholderTextColor="#94A3B8"
                style={[
                  styles.modalInput,
                  {
                    color: colors.text,
                    borderColor: isDark ? "#475569" : "#CBD5E1",
                    backgroundColor: isDark ? "#111827" : "#F8FAFC",
                  },
                ]}
              />

              <Text style={[styles.modalFieldLabel, { color: colors.text }]}>
                Rango horario de llegada *
              </Text>
              <TextInput
                value={formPropuesta.hora}
                onChangeText={(text) =>
                  setFormPropuesta((prev) => ({ ...prev, hora: text }))
                }
                placeholder="Ej: 14:00 a 16:00 hs"
                placeholderTextColor="#94A3B8"
                style={[
                  styles.modalInput,
                  {
                    color: colors.text,
                    borderColor: isDark ? "#475569" : "#CBD5E1",
                    backgroundColor: isDark ? "#111827" : "#F8FAFC",
                  },
                ]}
              />

              <Text style={[styles.modalFieldLabel, { color: colors.text }]}>
                Presupuesto estimado ($)
              </Text>
              <TextInput
                value={formPropuesta.presupuesto}
                onChangeText={(text) =>
                  setFormPropuesta((prev) => ({ ...prev, presupuesto: text }))
                }
                placeholder="Ej: $35.000"
                placeholderTextColor="#94A3B8"
                style={[
                  styles.modalInput,
                  {
                    color: colors.text,
                    borderColor: isDark ? "#475569" : "#CBD5E1",
                    backgroundColor: isDark ? "#111827" : "#F8FAFC",
                  },
                ]}
              />

              <Text style={[styles.modalFieldLabel, { color: colors.text }]}>
                Herramientas y materiales
              </Text>
              <TextInput
                value={formPropuesta.materiales}
                onChangeText={(text) =>
                  setFormPropuesta((prev) => ({ ...prev, materiales: text }))
                }
                placeholder="Ej: Llaves, cinta teflón, repuestos"
                placeholderTextColor="#94A3B8"
                style={[
                  styles.modalInput,
                  {
                    color: colors.text,
                    borderColor: isDark ? "#475569" : "#CBD5E1",
                    backgroundColor: isDark ? "#111827" : "#F8FAFC",
                  },
                ]}
              />

              <Text style={[styles.modalFieldLabel, { color: colors.text }]}>
                Observaciones adicionales
              </Text>
              <TextInput
                value={formPropuesta.nota}
                onChangeText={(text) =>
                  setFormPropuesta((prev) => ({ ...prev, nota: text }))
                }
                placeholder="Ej: Aviso antes de salir hacia el domicilio."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={2}
                style={[
                  styles.modalInput,
                  {
                    color: colors.text,
                    borderColor: isDark ? "#475569" : "#CBD5E1",
                    backgroundColor: isDark ? "#111827" : "#F8FAFC",
                    height: 55,
                  },
                ]}
              />
            </ScrollView>

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                onPress={() => setMostrarModalPropuesta(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleEnviarPropuesta}
                style={styles.modalSubmitBtn}
              >
                <Ionicons name="send" size={14} color="#FFFFFF" />
                <Text style={styles.modalSubmitBtnText}>Enviar Propuesta</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={mostrarModalSeguridad}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setMostrarModalSeguridad(false)}
      >
        <View style={styles.securityModalOverlay}>
          <View
            style={[
              styles.securityModalContainer,
              { backgroundColor: isDark ? "#1E293B" : "#FFFFFF" },
            ]}
          >
            <View style={styles.securityModalHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Ionicons name="shield-checkmark" size={20} color="#10B981" />
                <Text
                  style={[
                    styles.securityModalTitle,
                    { color: isDark ? "#FFFFFF" : "#0F172A" },
                  ]}
                >
                  Garantía y Seguridad
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setMostrarModalSeguridad(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name="close"
                  size={20}
                  color={isDark ? "#9CA3AF" : "#64748B"}
                />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 380, marginTop: 12 }}>
              <View
                style={[
                  styles.securityCard,
                  {
                    backgroundColor: isDark
                      ? "rgba(16, 185, 129, 0.1)"
                      : "#F0FDF4",
                    borderColor: isDark
                      ? "rgba(16, 185, 129, 0.25)"
                      : "#BBF7D0",
                  },
                ]}
              >
                <Text style={styles.securityCardIcon}>🛡️</Text>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.securityCardTitle,
                      { color: isDark ? "#6EE7B7" : "#065F46" },
                    ]}
                  >
                    1. Pago Protegido (Escrow)
                  </Text>
                  <Text
                    style={[
                      styles.securityCardDesc,
                      { color: isDark ? "#D1D5DB" : "#374151" },
                    ]}
                  >
                    Tu dinero queda resguardado de forma segura en la plataforma
                    y solo se libera al profesional cuando confirmás que el
                    trabajo fue completado a tu satisfacción.
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.securityCard,
                  {
                    backgroundColor: isDark
                      ? "rgba(217, 119, 6, 0.1)"
                      : "#FFFBEB",
                    borderColor: isDark ? "rgba(217, 119, 6, 0.25)" : "#FDE68A",
                    marginTop: 10,
                  },
                ]}
              >
                <Text style={styles.securityCardIcon}>🚫</Text>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.securityCardTitle,
                      { color: isDark ? "#FCD34D" : "#92400E" },
                    ]}
                  >
                    2. Nunca abones por fuera
                  </Text>
                  <Text
                    style={[
                      styles.securityCardDesc,
                      { color: isDark ? "#D1D5DB" : "#374151" },
                    ]}
                  >
                    No realices transferencias directas a CBU/alias personales
                    ni entregues pagos en efectivo fuera de la app. Hacerlo
                    anula la garantía y el reembolso.
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.securityCard,
                  {
                    backgroundColor: isDark
                      ? "rgba(59, 130, 246, 0.1)"
                      : "#EFF6FF",
                    borderColor: isDark
                      ? "rgba(59, 130, 246, 0.25)"
                      : "#BFDBFE",
                    marginTop: 10,
                  },
                ]}
              >
                <Text style={styles.securityCardIcon}>⚖️</Text>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.securityCardTitle,
                      { color: isDark ? "#93C5FD" : "#1E40AF" },
                    ]}
                  >
                    3. Mediación y Soporte 24/7
                  </Text>
                  <Text
                    style={[
                      styles.securityCardDesc,
                      { color: isDark ? "#D1D5DB" : "#374151" },
                    ]}
                  >
                    Todos los mensajes, fotos y notas de voz registrados en este
                    chat constituyen respaldo oficial para que nuestro equipo de
                    mediación intervenga ante cualquier disconformidad.
                  </Text>
                </View>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={styles.securityModalCloseBtn}
              onPress={() => setMostrarModalSeguridad(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.securityModalCloseBtnText}>
                Entendido, mantener chat protegido
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <IncomingCallModal
        visible={Boolean(llamadaEntrante)}
        invitation={llamadaEntrante}
        onAccept={(inv) => {
          aceptarVideollamada(inv);
        }}
        onReject={(inv) => rechazarVideollamada(inv)}
      />

      <OutgoingCallModal
        visible={llamadaSaliente}
        targetUser={otherPerson}
        onCancel={cancelarLlamadaSaliente}
      />

      {securityAlert && (
        <AppAlertModal
          visible={securityAlert.visible}
          variant="warning"
          icon="shield-checkmark-outline"
          title={securityAlert.title}
          message={securityAlert.message}
          secondaryLabel="Modificar Mensaje"
          onSecondaryPress={() => setSecurityAlert(null)}
          primaryLabel="Enviar de todos modos"
          onPrimaryPress={() => {
            const textToSend = securityAlert.pendingText;
            setSecurityAlert(null);
            ejecutarEnvio(textToSend);
          }}
          onClose={() => setSecurityAlert(null)}
        />
      )}

      {/* Menú de Seguridad y Opciones */}
      <Modal
        visible={mostrarMenuOpciones}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setMostrarMenuOpciones(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setMostrarMenuOpciones(false)}
        >
          <View
            style={[
              styles.actionSheetContainer,
              { backgroundColor: isDark ? "#1F2937" : "#FFFFFF" },
            ]}
          >
            <View style={styles.actionSheetHandle} />
            <Text
              style={[
                styles.actionSheetTitle,
                { color: isDark ? "#FDFCF4" : "#1E293B" },
              ]}
            >
              Seguridad y Auditoría
            </Text>

            <TouchableOpacity
              style={styles.actionSheetOption}
              onPress={() => {
                setMostrarMenuOpciones(false);
                setMostrarModalDenuncia(true);
              }}
            >
              <View
                style={[
                  styles.actionSheetIconCircle,
                  { backgroundColor: "rgba(245, 158, 11, 0.15)" },
                ]}
              >
                <Ionicons name="shield-checkmark" size={18} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.actionSheetOptionText,
                    { color: isDark ? "#FDFCF4" : "#1E293B" },
                  ]}
                >
                  Denunciar usuario
                </Text>
                <Text style={styles.actionSheetOptionSub}>
                  Radicar reporte formal ante el Administrador
                </Text>
              </View>
            </TouchableOpacity>

            {!estaBloqueado && (
              <TouchableOpacity
                style={styles.actionSheetOption}
                onPress={() => {
                  setMostrarMenuOpciones(false);
                  setMostrarModalBloqueo(true);
                }}
              >
                <View
                  style={[
                    styles.actionSheetIconCircle,
                    { backgroundColor: "rgba(239, 68, 68, 0.15)" },
                  ]}
                >
                  <Ionicons name="ban" size={18} color="#EF4444" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.actionSheetOptionText, { color: "#EF4444" }]}
                  >
                    Bloquear a este usuario
                  </Text>
                  <Text style={styles.actionSheetOptionSub}>
                    Interrumpir mensajes y videollamadas
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.actionSheetCancelBtn,
                { backgroundColor: isDark ? "#111827" : "#F1F5F9" },
              ]}
              onPress={() => setMostrarMenuOpciones(false)}
            >
              <Text
                style={[
                  styles.actionSheetCancelText,
                  { color: isDark ? "#D1D5DB" : "#64748B" },
                ]}
              >
                Cancelar
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Modal de Bloqueo de Usuario */}
      <Modal
        visible={mostrarModalBloqueo}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setMostrarModalBloqueo(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.securityModalCard,
              { backgroundColor: isDark ? "#121826" : "#FFFFFF" },
            ]}
          >
            <View style={styles.securityModalCardHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <View style={styles.iconCircleDanger}>
                  <Ionicons name="ban" size={18} color="#EF4444" />
                </View>
                <View>
                  <Text
                    style={[
                      styles.securityModalCardTitle,
                      { color: isDark ? "#FDFCF4" : "#1E293B" },
                    ]}
                  >
                    Bloquear Usuario
                  </Text>
                  <Text style={styles.securityModalCardSubtitle}>
                    {otherPerson.name}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setMostrarModalBloqueo(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={isDark ? "#9CA3AF" : "#64748B"}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 420 }}
            >
              <Text
                style={[
                  styles.modalSectionLabel,
                  { color: isDark ? "#E5E7EB" : "#374151" },
                ]}
              >
                Motivo del bloqueo (obligatorio):
              </Text>

              {[
                "Trato inadecuado o irrespetuoso",
                "Insistencia de contacto o cobro por fuera",
                "Spam o mensajes no deseados",
                "Desacuerdo grave o incumplimiento",
                "Otro motivo",
              ].map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[
                    styles.radioOptionPill,
                    {
                      backgroundColor:
                        motivoBloqueo === m
                          ? isDark
                            ? "rgba(239, 68, 68, 0.15)"
                            : "#FEE2E2"
                          : isDark
                            ? "#1F2937"
                            : "#F8FAFC",
                      borderColor:
                        motivoBloqueo === m
                          ? "#EF4444"
                          : isDark
                            ? "#374151"
                            : "#E2E8F0",
                    },
                  ]}
                  onPress={() => setMotivoBloqueo(m)}
                >
                  <Ionicons
                    name={
                      motivoBloqueo === m
                        ? "radio-button-on"
                        : "radio-button-off"
                    }
                    size={16}
                    color={motivoBloqueo === m ? "#EF4444" : "#94A3B8"}
                  />
                  <Text
                    style={[
                      styles.radioOptionText,
                      {
                        color:
                          motivoBloqueo === m
                            ? "#EF4444"
                            : isDark
                              ? "#D1D5DB"
                              : "#475569",
                        fontWeight: motivoBloqueo === m ? "700" : "500",
                      },
                    ]}
                  >
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}

              <Text
                style={[
                  styles.modalSectionLabel,
                  { color: isDark ? "#E5E7EB" : "#374151", marginTop: 12 },
                ]}
              >
                Aclaración adicional (opcional):
              </Text>
              <TextInput
                value={detalleBloqueo}
                onChangeText={setDetalleBloqueo}
                placeholder="Explica brevemente los hechos..."
                placeholderTextColor="#94A3B8"
                multiline={true}
                numberOfLines={3}
                style={[
                  styles.modalTextarea,
                  {
                    backgroundColor: isDark ? "#1F2937" : "#F8FAFC",
                    borderColor: isDark ? "#374151" : "#E2E8F0",
                    color: isDark ? "#FDFCF4" : "#1E293B",
                  },
                ]}
              />

              <View style={styles.warningAlertBox}>
                <Ionicons name="alert-circle" size={18} color="#D97706" />
                <Text style={styles.warningAlertText}>
                  Al confirmar, se cerrará de inmediato cualquier videollamada
                  activa y no podrán volver a intercambiar mensajes.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.modalActionButtonsRow}>
              <TouchableOpacity
                style={[
                  styles.modalSecondaryBtn,
                  { borderColor: isDark ? "#374151" : "#CBD5E1" },
                ]}
                onPress={() => setMostrarModalBloqueo(false)}
                disabled={bloqueando}
              >
                <Text
                  style={[
                    styles.modalSecondaryBtnText,
                    { color: isDark ? "#D1D5DB" : "#64748B" },
                  ]}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalDangerBtn, bloqueando && { opacity: 0.6 }]}
                onPress={handleBloquearUsuario}
                disabled={bloqueando}
              >
                {bloqueando ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="ban" size={16} color="#FFFFFF" />
                )}
                <Text style={styles.modalDangerBtnText}>
                  {bloqueando ? "Bloqueando..." : "Confirmar Bloqueo"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal de Denuncia de Usuario */}
      <Modal
        visible={mostrarModalDenuncia}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setMostrarModalDenuncia(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.securityModalCard,
              { backgroundColor: isDark ? "#121826" : "#FFFFFF" },
            ]}
          >
            <View style={styles.securityModalCardHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <View
                  style={[
                    styles.iconCircleDanger,
                    { backgroundColor: "rgba(245, 158, 11, 0.15)" },
                  ]}
                >
                  <Ionicons name="shield-checkmark" size={18} color="#D97706" />
                </View>
                <View>
                  <Text
                    style={[
                      styles.securityModalCardTitle,
                      { color: isDark ? "#FDFCF4" : "#1E293B" },
                    ]}
                  >
                    Denunciar Usuario
                  </Text>
                  <Text style={styles.securityModalCardSubtitle}>
                    Auditoría para {otherPerson.name}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setMostrarModalDenuncia(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={isDark ? "#9CA3AF" : "#64748B"}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 420 }}
            >
              <Text
                style={[
                  styles.modalSectionLabel,
                  { color: isDark ? "#E5E7EB" : "#374151" },
                ]}
              >
                Falta tipificada cometida:
              </Text>

              {[
                {
                  tipo: "PAGO_FUERA_PLATAFORMA",
                  titulo: "💸 Cobro/pago por fuera de plataforma",
                  sub: "Evasión de Garantía Escrow",
                },
                {
                  tipo: "ACOSO_O_LENGUAJE_OFENSIVO",
                  titulo: "🤬 Lenguaje ofensivo o acoso",
                  sub: "Insultos o conducta inapropiada",
                },
                {
                  tipo: "INCUMPLIMIENTO_SERVICIO",
                  titulo: "🚫 Incumplimiento del servicio",
                  sub: "Ausencia o abandono del trabajo",
                },
                {
                  tipo: "SUPLANTACION_O_FRAUDE",
                  titulo: "🎭 Perfil falso o fraude",
                  sub: "Suplantación de identidad o engaño",
                },
                {
                  tipo: "OTRO",
                  titulo: "⚠️ Otro motivo grave",
                  sub: "Infracción a las condiciones de uso",
                },
              ].map((item) => (
                <TouchableOpacity
                  key={item.tipo}
                  style={[
                    styles.radioOptionPill,
                    {
                      backgroundColor:
                        tipoMotivoDenuncia === item.tipo
                          ? isDark
                            ? "rgba(245, 158, 11, 0.15)"
                            : "#FEF3C7"
                          : isDark
                            ? "#1F2937"
                            : "#F8FAFC",
                      borderColor:
                        tipoMotivoDenuncia === item.tipo
                          ? "#D97706"
                          : isDark
                            ? "#374151"
                            : "#E2E8F0",
                    },
                  ]}
                  onPress={() => setTipoMotivoDenuncia(item.tipo)}
                >
                  <Ionicons
                    name={
                      tipoMotivoDenuncia === item.tipo
                        ? "radio-button-on"
                        : "radio-button-off"
                    }
                    size={16}
                    color={
                      tipoMotivoDenuncia === item.tipo ? "#D97706" : "#94A3B8"
                    }
                  />
                  <View style={{ flex: 1, marginLeft: 6 }}>
                    <Text
                      style={[
                        styles.radioOptionText,
                        {
                          color:
                            tipoMotivoDenuncia === item.tipo
                              ? "#B45309"
                              : isDark
                                ? "#D1D5DB"
                                : "#475569",
                          fontWeight:
                            tipoMotivoDenuncia === item.tipo ? "700" : "500",
                        },
                      ]}
                    >
                      {item.titulo}
                    </Text>
                    <Text style={{ fontSize: 11, color: "#94A3B8" }}>
                      {item.sub}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}

              <Text
                style={[
                  styles.modalSectionLabel,
                  { color: isDark ? "#E5E7EB" : "#374151", marginTop: 12 },
                ]}
              >
                Descargo y detalles de los hechos *:
              </Text>
              <TextInput
                value={detalleDenuncia}
                onChangeText={setDetalleDenuncia}
                placeholder="Explica detalladamente la situación para la auditoría..."
                placeholderTextColor="#94A3B8"
                multiline={true}
                numberOfLines={3}
                style={[
                  styles.modalTextarea,
                  {
                    backgroundColor: isDark ? "#1F2937" : "#F8FAFC",
                    borderColor: isDark ? "#374151" : "#E2E8F0",
                    color: isDark ? "#FDFCF4" : "#1E293B",
                  },
                ]}
              />

              <TouchableOpacity
                style={[
                  styles.checkboxRow,
                  { backgroundColor: isDark ? "#1F2937" : "#F1F5F9" },
                ]}
                onPress={() => setBloquearAlDenunciar((prev) => !prev)}
              >
                <Ionicons
                  name={bloquearAlDenunciar ? "checkbox" : "square-outline"}
                  size={20}
                  color={bloquearAlDenunciar ? "#EF4444" : "#94A3B8"}
                />
                <Text
                  style={[
                    styles.checkboxText,
                    { color: isDark ? "#FDFCF4" : "#1E293B" },
                  ]}
                >
                  Bloquear también a este usuario para no recibir más mensajes
                  ni llamadas
                </Text>
              </TouchableOpacity>
            </ScrollView>

            <View style={styles.modalActionButtonsRow}>
              <TouchableOpacity
                style={[
                  styles.modalSecondaryBtn,
                  { borderColor: isDark ? "#374151" : "#CBD5E1" },
                ]}
                onPress={() => setMostrarModalDenuncia(false)}
                disabled={denunciando}
              >
                <Text
                  style={[
                    styles.modalSecondaryBtnText,
                    { color: isDark ? "#D1D5DB" : "#64748B" },
                  ]}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalDangerBtn, denunciando && { opacity: 0.6 }]}
                onPress={handleDenunciarUsuario}
                disabled={denunciando}
              >
                {denunciando ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
                )}
                <Text style={styles.modalDangerBtnText}>
                  {denunciando ? "Enviando..." : "Enviar Denuncia"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: 6,
    marginRight: 8,
  },
  headerProfile: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  headerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 10,
  },
  headerTextContainer: {
    flex: 1,
  },
  nameVerifiedRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerName: {
    fontSize: 17,
    fontWeight: "700",
  },
  headerProfession: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 1,
  },
  videoButton: {
    padding: 6,
  },
  blockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#FDE68A",
  },
  blockedBannerText: {
    marginLeft: 8,
    fontSize: 12.5,
    color: "#92400E",
    flex: 1,
    lineHeight: 18,
  },
  headerRefreshIndicator: {
    marginLeft: 8,
  },
  refreshErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
  escrowBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  escrowStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  escrowActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
  },
  escrowText: {
    fontSize: 13,
    fontWeight: "700",
    flex: 1,
  },
  releaseButton: {
    flex: 1,
    backgroundColor: "#10B981",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  releaseButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  datePillContainer: {
    alignItems: "center",
    marginVertical: 12,
  },
  datePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dateText: {
    fontSize: 11,
    fontWeight: "600",
  },
  callSummaryRow: {
    width: "100%",
    alignItems: "center",
    marginVertical: 10,
  },
  callSummaryBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: "85%",
    gap: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  callSummaryIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  callSummaryTitle: {
    fontSize: 12,
    fontWeight: "700",
  },
  callSummarySubtitle: {
    fontSize: 11,
    color: "#94A3B8",
  },
  callToActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FF8C00",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 6,
    alignSelf: "flex-start",
  },
  callToActionText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  callSummaryTime: {
    fontSize: 10,
    color: "#94A3B8",
    marginLeft: 4,
  },
  messageRow: {
    flexDirection: "row",
    marginVertical: 6,
    alignItems: "flex-end",
  },
  messageRowLeft: {
    justifyContent: "flex-start",
    marginRight: 48,
  },
  messageRowRight: {
    justifyContent: "flex-end",
    marginLeft: 48,
  },
  bubbleAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    marginRight: 8,
    marginBottom: 2,
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    maxWidth: "85%",
  },
  bubbleOther: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  bubbleUser: {
    backgroundColor: "#FF8C00",
    borderBottomRightRadius: 4,
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  typingBubble: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 40,
    justifyContent: "center",
  },
  typingDotsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 16,
  },
  typingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  attachedImageContainer: {
    width: 210,
    height: 145,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 6,
    position: "relative",
    cursor: Platform.OS === "web" ? ("pointer" as any) : undefined,
  },
  attachedImage: {
    width: 210,
    height: 145,
    borderRadius: 12,
  },
  imageOverlayBadge: {
    position: "absolute",
    bottom: 6,
    right: 6,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  imageOverlayText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "600",
  },
  lightboxBackdrop: {
    position: (Platform.OS === "web" ? "fixed" : "absolute") as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
    backgroundColor: "rgba(0, 0, 0, 0.95)",
    justifyContent: "space-between",
    zIndex: 999999,
  },
  lightboxHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 52 : 30,
    paddingHorizontal: 16,
    paddingBottom: 12,
    zIndex: 10,
  },
  lightboxButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  lightboxCloseButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(239, 68, 68, 0.9)",
  },
  lightboxButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  lightboxImageScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  lightboxFullImage: {
    width: "100%",
    height: 480,
  },
  lightboxFullImageZoomed: {
    width: 650,
    height: 650,
  },
  lightboxFooter: {
    alignItems: "center",
    paddingBottom: Platform.OS === "ios" ? 36 : 20,
    paddingTop: 8,
  },
  lightboxFooterCloseBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
  },
  lightboxFooterText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
  },
  bubbleFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    marginTop: 4,
  },
  timeText: {
    fontSize: 10.5,
  },
  tickIcon: {
    marginLeft: 4,
  },
  suggestionsContainer: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  suggestionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 4,
  },
  suggestionsLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FF8C00",
  },
  refreshSuggestionsButton: {
    padding: 2,
    marginLeft: 2,
  },
  suggestionsScrollContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 10,
  },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 1,
    elevation: 1,
  },
  suggestionChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  cameraButton: {
    padding: 6,
  },
  input: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 14,
  },
  actionButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FF8C00",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  recordingBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(239, 68, 68, 0.08)",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.25)",
  },
  recordingInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#EF4444",
  },
  recordingTimerText: {
    fontSize: 14,
    fontWeight: "700",
  },
  recordingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cancelRecordButton: {
    padding: 6,
  },
  sendRecordButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FF8C00",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyConversationContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 50,
  },
  emptyConversationIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255, 140, 0, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyConversationTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  emptyConversationSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  calendarButton: {
    padding: 6,
  },
  propuestaCard: {
    width: "90%",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    marginBottom: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  propuestaCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 140, 0, 0.2)",
    paddingBottom: 10,
    marginBottom: 10,
  },
  propuestaIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255, 140, 0, 0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  propuestaTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  propuestaSubtitle: {
    fontSize: 11,
    color: "#94A3B8",
  },
  propuestaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  propuestaBadgePendiente: {
    backgroundColor: "#FEF3C7",
    borderColor: "#FCD34D",
  },
  propuestaBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  propuestaBadgeTextPendiente: {
    color: "#B45309",
    fontSize: 10.5,
    fontWeight: "700",
  },
  propuestaBadgeAceptada: {
    backgroundColor: "#D1FAE5",
    borderColor: "#6EE7B7",
  },
  propuestaBadgeTextAceptada: {
    color: "#047857",
    fontSize: 10.5,
    fontWeight: "700",
  },
  propuestaBadgeReprogramar: {
    backgroundColor: "#DBEAFE",
    borderColor: "#93C5FD",
  },
  propuestaBadgeTextReprogramar: {
    color: "#1D4ED8",
    fontSize: 10.5,
    fontWeight: "700",
  },
  propuestaGrid: {
    gap: 8,
    marginBottom: 8,
  },
  propuestaGridItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 8,
  },
  propuestaLabel: {
    fontSize: 9.5,
    color: "#94A3B8",
  },
  propuestaVal: {
    fontSize: 12,
    fontWeight: "600",
  },
  propuestaNotaBox: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255, 140, 0, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 140, 0, 0.2)",
    marginBottom: 8,
  },
  propuestaNotaTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: "#D97706",
  },
  propuestaNotaText: {
    fontSize: 11.5,
    marginTop: 2,
  },
  propuestaActionsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
    marginBottom: 6,
  },
  propuestaAcceptBtn: {
    flex: 1,
    backgroundColor: "#10B981",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  propuestaAcceptBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  propuestaReprogramBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: "rgba(148, 163, 184, 0.2)",
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  propuestaReprogramBtnText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
  },
  propuestaWaitText: {
    fontSize: 11,
    fontStyle: "italic",
    color: "#94A3B8",
    textAlign: "center",
    marginVertical: 4,
  },
  propuestaConfirmedContainer: {
    gap: 6,
    marginVertical: 4,
  },
  googleCalendarBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255, 140, 0, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 140, 0, 0.3)",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  googleCalendarBtnText: {
    color: "#FF8C00",
    fontSize: 12,
    fontWeight: "700",
  },
  propuestaConfirmedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
    borderRadius: 10,
    paddingVertical: 8,
    marginVertical: 4,
  },
  propuestaConfirmedText: {
    color: "#059669",
    fontSize: 11.5,
    fontWeight: "700",
  },
  propuestaReprogramBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(59, 130, 246, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(59, 130, 246, 0.3)",
    borderRadius: 10,
    paddingVertical: 8,
    marginVertical: 4,
  },
  propuestaReprogramText: {
    color: "#2563EB",
    fontSize: 11.5,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.06)",
    paddingBottom: 12,
    marginBottom: 16,
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  modalHeaderSubtitle: {
    fontSize: 11,
    color: "#94A3B8",
  },
  modalFieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
    marginTop: 8,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  modalButtonsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalCancelBtnText: {
    color: "#64748B",
    fontSize: 13,
    fontWeight: "600",
  },
  modalSubmitBtn: {
    backgroundColor: "#FF8C00",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  modalSubmitBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  securityTipsBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  securityTipsBtnText: {
    fontSize: 13,
    fontWeight: "700",
  },
  liveSecurityAlert: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  liveSecurityAlertTitle: {
    fontSize: 11,
    fontWeight: "700",
  },
  liveSecurityAlertText: {
    fontSize: 10.5,
    lineHeight: 14,
    marginTop: 2,
  },
  msgSecurityWarning: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 6,
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  msgSecurityWarningUser: {
    backgroundColor: "rgba(217, 119, 6, 0.35)",
    borderColor: "rgba(253, 230, 138, 0.4)",
  },
  msgSecurityWarningDark: {
    backgroundColor: "rgba(120, 53, 15, 0.3)",
    borderColor: "rgba(217, 119, 6, 0.3)",
  },
  msgSecurityWarningLight: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
  },
  msgSecurityWarningTitle: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  msgSecurityWarningText: {
    fontSize: 10,
    lineHeight: 13,
    marginTop: 1,
  },
  securityModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  securityModalContainer: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  securityModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.08)",
  },
  securityModalTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  securityCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  securityCardIcon: {
    fontSize: 18,
    marginTop: 2,
  },
  securityCardTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  securityCardDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  securityModalCloseBtn: {
    marginTop: 18,
    backgroundColor: "#10B981",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  securityModalCloseBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  menuOpcionesBtn: {
    padding: 6,
    borderRadius: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  actionSheetContainer: {
    width: "100%",
    maxWidth: 440,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === "ios" ? 36 : 24,
    marginTop: "auto",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 10,
  },
  actionSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#94A3B8",
    alignSelf: "center",
    marginBottom: 14,
  },
  actionSheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 16,
  },
  actionSheetOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    gap: 12,
  },
  actionSheetIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  actionSheetOptionText: {
    fontSize: 14,
    fontWeight: "700",
  },
  actionSheetOptionSub: {
    fontSize: 11.5,
    color: "#94A3B8",
    marginTop: 2,
  },
  actionSheetCancelBtn: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  actionSheetCancelText: {
    fontSize: 14,
    fontWeight: "600",
  },
  securityModalCard: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 20,
    padding: 20,
    maxHeight: "90%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  securityModalCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.08)",
  },
  iconCircleDanger: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  securityModalCardTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  securityModalCardSubtitle: {
    fontSize: 11.5,
    color: "#94A3B8",
  },
  modalSectionLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    marginBottom: 8,
  },
  radioOptionPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    marginBottom: 8,
    gap: 8,
  },
  radioOptionText: {
    fontSize: 13,
  },
  modalTextarea: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    textAlignVertical: "top",
    minHeight: 70,
  },
  warningAlertBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.3)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    marginBottom: 4,
    gap: 8,
  },
  warningAlertText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    color: "#D97706",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    marginTop: 12,
    marginBottom: 4,
    gap: 10,
  },
  checkboxText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "500",
  },
  modalActionButtonsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 16,
  },
  modalSecondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSecondaryBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  modalDangerBtn: {
    flex: 1.5,
    backgroundColor: "#EF4444",
    borderRadius: 12,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  modalDangerBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
});
