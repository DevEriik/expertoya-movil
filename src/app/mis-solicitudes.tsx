import AbrirDisputaModal from "@/components/solicitudes/AbrirDisputaModal";
import CreateReviewModal from "@/components/solicitudes/CreateReviewModal";
import { SkeletonSolicitudList } from "@/components/skeletons/ScreenSkeletons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { apiClient } from "@/utils/api";
import { peekCachedJson } from "@/utils/apiCache";
import type { DisputaData } from "@/utils/disputasApi";
import { Ionicons } from '@/components/ui/VectorIcons';
import { useLocalSearchParams, useRouter } from '@/navigation/routerCompat';
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface SolicitudEnviada {
  _id: string;
  id?: string;
  profesionalId?: string;
  profesional: {
    id?: string;
    usuario: {
      nombre: string;
      apellido: string;
      fotoPerfil?: string;
    };
  };
  fechaTentativa: string;
  franjaHoraria: string;
  descripcion: string;
  servicio?: {
    titulo_servicio?: string;
  };
  estado:
    | "PENDIENTE"
    | "ACEPTADO"
    | "EN_CURSO"
    | "RECHAZADA"
    | "RECHAZADO"
    | "CANCELADA_AUTO"
    | "FINALIZADO"
    | "FINALIZADA"
    | "DISPUTA";
  pagos?: {
    id: string;
    estado_pago: string;
    monto_total: string | number;
  }[];
  createdAt: string;
  pagoLiberado?: boolean;
  resena?: {
    id: string;
    calificacion: number;
    comentario?: string | null;
    fotosUrls?: string[];
    createdAt: string;
  } | null;
}

type ThemeColors = ReturnType<typeof useTheme>;

function getStatusBadge(estado: string) {
  switch (estado) {
    case "FINALIZADO":
    case "FINALIZADA":
      return {
        text: "Finalizada",
        color: "#00BFA5",
        icon: "checkmark-done-circle-outline",
      };
    case "PENDIENTE":
      return {
        text: "Pendiente (Esperando respuesta)",
        color: "#FBBF24",
        icon: "time-outline",
      };
    case "ACEPTADO":
      return {
        text: "Aceptada",
        color: "#34D399",
        icon: "checkmark-circle-outline",
      };
    case "EN_CURSO":
      return {
        text: "En curso",
        color: "#38BDF8",
        icon: "construct-outline",
      };
    case "RECHAZADO":
      return {
        text: "Rechazada",
        color: "#F87171",
        icon: "close-circle-outline",
      };
    case "CANCELADA_AUTO":
      return {
        text: "Expirada (+48h sin respuesta)",
        color: "#9CA3AF",
        icon: "alert-circle-outline",
      };
    case "DISPUTA":
      return {
        text: "En disputa · Pago congelado",
        color: "#EF4444",
        icon: "shield-half-outline",
      };
    default:
      return { text: estado, color: "#9CA3AF", icon: "help-outline" };
  }
}

function formatearFecha(fechaIso: string) {
  if (!fechaIso) return "Fecha no especificada";
  const date = new Date(fechaIso);
  const dia = String(date.getDate()).padStart(2, "0");
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const anio = date.getFullYear();
  return `${dia}/${mes}/${anio}`;
}

interface SolicitudCardProps {
  solicitud: SolicitudEnviada;
  colors: ThemeColors;
  onCalificar: (solicitud: SolicitudEnviada) => void;
  onGestionarPago: (solicitud: SolicitudEnviada) => void;
  onIniciarReclamo: (solicitud: SolicitudEnviada) => void;
}

const SolicitudCard = React.memo(function SolicitudCard({
  solicitud: item,
  colors,
  onCalificar,
  onGestionarPago,
  onIniciarReclamo,
}: SolicitudCardProps) {
  const badge = getStatusBadge(item.estado);
  const nombrePro = item.profesional?.usuario
    ? `${item.profesional.usuario.nombre} ${item.profesional.usuario.apellido}`
    : "Profesional";

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: colors.backgroundSelected,
        },
      ]}
    >
      <View style={styles.cardHeader}>
        <Text style={[styles.proName, { color: colors.text }]}>
          {nombrePro}
        </Text>
        <View
          style={[
            styles.badgeContainer,
            { backgroundColor: badge.color + "20" },
          ]}
        >
          <Ionicons
            name={badge.icon as any}
            size={14}
            color={badge.color}
            style={{ marginRight: 4 }}
          />
          <Text style={[styles.badgeText, { color: badge.color }]}>
            {badge.text}
          </Text>
        </View>
      </View>

      <View style={styles.detailRow}>
        <Ionicons name="calendar-outline" size={14} color="#FFB74D" />
        <Text style={[styles.detailText, { color: colors.textSecondary }]}>
          Fecha: {formatearFecha(item.fechaTentativa)}
        </Text>
      </View>

      <View style={styles.detailRow}>
        <Ionicons name="time-outline" size={14} color="#FFB74D" />
        <Text style={[styles.detailText, { color: colors.textSecondary }]}>
          Franja: {item.franjaHoraria}
        </Text>
      </View>

      <Text
        style={[
          styles.descripcion,
          { color: colors.text, backgroundColor: colors.background },
        ]}
      >
        "{item.descripcion}"
      </Text>

      {(() => {
        const esFinalizada =
          item.estado === "FINALIZADO" || item.estado === "FINALIZADA";
        const esLiberada = item.pagoLiberado !== false;

        if (!esFinalizada || !esLiberada) return null;

        if (item.resena) {
          return (
            <View style={styles.badgeCalificadoContainer}>
              <View style={styles.badgeCalificado}>
                <Ionicons name="star" size={14} color="#F59E0B" />
                <Text style={styles.badgeCalificadoText}>
                  Calificado ⭐ {item.resena.calificacion}/5
                </Text>
              </View>
              <Text style={styles.fechaResenaText}>
                {item.resena.createdAt
                  ? formatearFecha(item.resena.createdAt)
                  : ""}
              </Text>
            </View>
          );
        }

        return (
          <TouchableOpacity
            style={styles.calificarBtn}
            onPress={() => onCalificar(item)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Calificar servicio"
          >
            <Ionicons name="star" size={16} color="#FFFFFF" />
            <Text style={styles.calificarBtnText}>Calificar servicio</Text>
          </TouchableOpacity>
        );
      })()}
      {(item.estado === "ACEPTADO" || item.estado === "EN_CURSO") && (
        <TouchableOpacity
          style={[styles.payButton, { borderColor: colors.primary }]}
          onPress={() => onGestionarPago(item)}
          accessibilityRole="button"
          accessibilityLabel="Gestionar el pago de esta solicitud"
        >
          <Ionicons name="card-outline" size={18} color={colors.primary} />
          <Text style={[styles.payButtonText, { color: colors.primary }]}>
            Gestionar pago
          </Text>
        </TouchableOpacity>
      )}

      {(() => {
        const ultimoPago = item.pagos?.[0];
        const enDisputa =
          item.estado === "DISPUTA" ||
          ultimoPago?.estado_pago === "EN_DISPUTA";
        const puedeReclamar =
          !enDisputa && ultimoPago?.estado_pago === "RETENIDO";

        if (enDisputa) {
          return (
            <View style={styles.disputaBanner}>
              <Ionicons
                name="lock-closed-outline"
                size={16}
                color="#FCA5A5"
              />
              <Text style={styles.disputaBannerText}>
                Transacción congelada por reclamo. Soporte está revisando el
                caso.
              </Text>
            </View>
          );
        }

        if (puedeReclamar) {
          return (
            <TouchableOpacity
              style={styles.reclamoBtn}
              onPress={() => onIniciarReclamo(item)}
              accessibilityRole="button"
              accessibilityLabel="Iniciar reclamo sobre este servicio"
            >
              <Ionicons
                name="shield-half-outline"
                size={16}
                color="#FCA5A5"
              />
              <Text style={styles.reclamoBtnText}>Iniciar reclamo</Text>
            </TouchableOpacity>
          );
        }

        return null;
      })()}
    </View>
  );
});

export default function MisSolicitudesScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark, highContrast } = useAccessibility();
  const router = useRouter();
  const { solicitudId: paramSolicitudId, openRate } = useLocalSearchParams<{
    solicitudId?: string;
    openRate?: string;
  }>();
  const flatListRef = useRef<FlatList<SolicitudEnviada>>(null);
  const handledParamRef = useRef<string | null>(null);
  const insets = useSafeAreaInsets();
  const cachedSolicitudes = peekCachedJson<
    SolicitudEnviada[] | { data?: SolicitudEnviada[] }
  >("/api/solicitudes/mias");
  const cachedSolicitudesList = Array.isArray(cachedSolicitudes)
    ? cachedSolicitudes
    : (cachedSolicitudes?.data ?? []);
  const [solicitudes, setSolicitudes] = useState<SolicitudEnviada[]>(
    () => cachedSolicitudesList,
  );
  const [loading, setLoading] = useState(() => cachedSolicitudes === null);
  const [solicitudDisputa, setSolicitudDisputa] =
    useState<SolicitudEnviada | null>(null);
  const [selectedSolicitud, setSelectedSolicitud] =
    useState<SolicitudEnviada | null>(null);
  const [showReviewModal, setShowReviewModal] = useState<boolean>(false);

  const fetchSolicitudes = async () => {
    try {
      setLoading(true);
      const response = await apiClient("/api/solicitudes/mias");
      if (response.ok) {
        const data = await response.json();
        setSolicitudes(Array.isArray(data) ? data : data.data || []);
      }
    } catch (error) {
      console.error("Error al cargar el historial de solicitudes:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSolicitudes();
  }, []);

  const handleCalificar = useCallback((solicitud: SolicitudEnviada) => {
    setSelectedSolicitud(solicitud);
    setShowReviewModal(true);
  }, []);

  useEffect(() => {
    if (!paramSolicitudId || solicitudes.length === 0) return;
    if (handledParamRef.current === paramSolicitudId) return;

    const index = solicitudes.findIndex(
      (s) => s._id === paramSolicitudId || s.id === paramSolicitudId,
    );
    if (index < 0) return;

    handledParamRef.current = paramSolicitudId;
    const target = solicitudes[index];

    setTimeout(() => {
      try {
        flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.2 });
      } catch {}
    }, 250);

    if (
      openRate === "1" &&
      target.estado === "FINALIZADO" &&
      !target.resena &&
      target.pagoLiberado !== false
    ) {
      handleCalificar(target);
    }
  }, [paramSolicitudId, openRate, solicitudes, handleCalificar]);

  const handleGestionarPago = useCallback(
    (solicitud: SolicitudEnviada) => {
      router.push(`/pagos/${solicitud._id}`);
    },
    [router],
  );

  const handleIniciarReclamo = useCallback((solicitud: SolicitudEnviada) => {
    setSolicitudDisputa(solicitud);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: SolicitudEnviada }) => (
      <SolicitudCard
        solicitud={item}
        colors={colors}
        onCalificar={handleCalificar}
        onGestionarPago={handleGestionarPago}
        onIniciarReclamo={handleIniciarReclamo}
      />
    ),
    [colors, handleCalificar, handleGestionarPago, handleIniciarReclamo],
  );

  const keyExtractor = useCallback(
    (item: SolicitudEnviada) => item._id,
    [],
  );

  const showSkeleton = loading && solicitudes.length === 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.headerBar,
          {
            paddingTop: insets.top + 15,
            backgroundColor: colors.backgroundElement,
            borderBottomColor: colors.backgroundSelected || "#334155",
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/(tabs)/profile");
            }
          }}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitleText, { color: colors.text }]}>
          Historial de Solicitudes
        </Text>

        <View style={{ width: 24 }} />
      </View>

      {showSkeleton ? (
        <SkeletonSolicitudList
          colors={colors}
          isDark={isDark}
          highContrast={highContrast}
          variant="enviada"
          style={styles.listContent}
        />
      ) : solicitudes.length === 0 ? (
        <View style={styles.center}>
          <Ionicons
            name="document-text-outline"
            size={64}
            color={colors.textSecondary}
          />
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            Todavía no has solicitado ningún servicio.
          </Text>
          <TouchableOpacity
            style={styles.buscarBtn}
            onPress={() => router.push("/(tabs)/search")}
          >
            <Text style={styles.buscarBtnText}>Buscar Profesionales</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={solicitudes}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.listContent}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          onScrollToIndexFailed={() => {}}
        />
      )}

      {selectedSolicitud && (
        <CreateReviewModal
          visible={showReviewModal}
          solicitudId={selectedSolicitud._id || selectedSolicitud.id!}
          profesionalNombre={`${selectedSolicitud.profesional?.usuario?.nombre || "Profesional"} ${selectedSolicitud.profesional?.usuario?.apellido || ""}`.trim()}
          onClose={() => {
            setShowReviewModal(false);
            setSelectedSolicitud(null);
          }}
          onSuccess={() => {
            setShowReviewModal(false);
            setSelectedSolicitud(null);
            fetchSolicitudes();
          }}
        />
      )}
      <AbrirDisputaModal
        visible={solicitudDisputa !== null}
        solicitudId={solicitudDisputa?._id || null}
        montoRetenido={solicitudDisputa?.pagos?.[0]?.monto_total}
        onClose={() => setSolicitudDisputa(null)}
        onDisputaCreada={(_disputa: DisputaData) => {
          const targetId = solicitudDisputa?._id;
          setSolicitudes((prev) =>
            prev.map((sol) =>
              sol._id === targetId
                ? {
                    ...sol,
                    estado: "DISPUTA",
                    pagos: sol.pagos?.map((p, idx) =>
                      idx === 0 ? { ...p, estado_pago: "EN_DISPUTA" } : p,
                    ),
                  }
                : sol,
            ),
          );
          fetchSolicitudes();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    marginBottom: 16,
  },
  backButton: {
    padding: 4,
  },
  headerTitleText: {
    fontSize: 18,
    fontWeight: "bold",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  card: { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 12 },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  proName: { fontSize: 16, fontWeight: "bold", flex: 1 },
  badgeContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: "600" },
  detailRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  detailText: { fontSize: 13, marginLeft: 6 },
  descripcion: {
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 8,
    padding: 8,
    borderRadius: 8,
  },
  payButton: {
    marginTop: 12,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  payButtonText: { fontSize: 14, fontWeight: "700" },
  emptyText: {
    textAlign: "center",
    fontSize: 14,
    marginTop: 12,
    marginBottom: 20,
  },
  buscarBtn: {
    backgroundColor: "#FFB74D",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buscarBtnText: { color: "#121826", fontWeight: "bold", fontSize: 14 },
  reviewTriggerContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(150, 150, 150, 0.15)",
  },
  badgeCalificadoContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(150, 150, 150, 0.15)",
  },
  badgeCalificado: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  badgeCalificadoText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#D97706",
  },
  fechaResenaText: {
    fontSize: 11,
    color: "#94A3B8",
  },
  calificarBtn: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FF8C00",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  calificarBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  reclamoBtn: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#EF4444",
    backgroundColor: "#EF44441A",
  },
  reclamoBtnText: {
    color: "#EF4444",
    fontSize: 13,
    fontWeight: "700",
  },
  disputaBanner: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#EF444466",
    backgroundColor: "#EF444418",
  },
  disputaBannerText: {
    flex: 1,
    color: "#FCA5A5",
    fontSize: 12.5,
    fontWeight: "600",
    lineHeight: 17,
  },
});
