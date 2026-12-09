import ConfirmDeleteModal from "@/components/ConfirmDeleteModal";
import { AppAlert } from "@/context/AlertContext";
import ServiceCard from "@/components/ServiceCard";
import { SettingsHeader } from "@/components/SettingsHeader";
import {
  SkeletonAccountDetailsBody,
  SkeletonAccountServiceList,
} from "@/components/skeletons/ScreenSkeletons";
import {
  SkeletonInline,
  useReducedMotion,
} from "@/components/ui/Skeleton";
import UserAvatar from "@/components/UserAvatar";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useFocusEffect, useRouter } from "@/navigation/routerCompat";
import { ServicioPublicadoItem } from "@/types/service";
import { apiClient } from "@/utils/api";
import { isProfesional } from "@/utils/roles";
import {
  deleteService,
  getPendingServicesRevalidation,
  getServices,
  MAX_ACTIVE_SERVICES,
  toggleServiceStatus,
} from "@/utils/servicesStorage";
import React, { useCallback, useEffect, useState } from "react";
import {
  DeviceEventEmitter,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ServiceDetailModal = React.lazy(
  () => import("@/components/ServiceDetailModal"),
);

export default function AccountDetailsScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark, highContrast } = useAccessibility();
  const router = useRouter();
  const { usuario } = useAuth();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const [services, setServices] = useState<ServicioPublicadoItem[]>([]);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [selectedServiceForDetail, setSelectedServiceForDetail] =
    useState<ServicioPublicadoItem | null>(null);
  const [serviceToDelete, setServiceToDelete] =
    useState<ServicioPublicadoItem | null>(null);
  const [isDeletingService, setIsDeletingService] = useState(false);
  const [solicitudesCount, setSolicitudesCount] = useState(0);
  const [solicitudesCountLoaded, setSolicitudesCountLoaded] = useState(false);
  const [isRefreshingServices, setIsRefreshingServices] = useState(false);

  const [profile, setProfile] = useState(() => {
    // Arrancamos con lo que ya tenemos en la sesión cacheada para mostrar el
    // perfil al instante y no pintar estados incorrectos mientras carga la API.
    const estadoValidadoCache = Boolean(usuario?.profesional?.estado_validado);

    return {
      nombre: usuario?.nombre || "Usuario",
      apellido: usuario?.apellido || "",
      trade: isProfesional(usuario?.rol) ? "Profesional" : "Cuenta de Cliente",
      zonas: usuario?.profesional?.ubicacion_geografica || "Sin definir",
      foto_perfil: "",
      estado_validado: estadoValidadoCache,
      estado_auditoria: (estadoValidadoCache
        ? "APROBADO"
        : null) as "PENDIENTE" | "APROBADO" | "RECHAZADO" | null,
      motivo_rechazo: null as string | null,
      tiene_solicitud: isProfesional(usuario?.rol),
      rol: usuario?.rol || "CLIENTE",
    };
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const fetchProfile = async () => {
        try {
          const res = await apiClient("/api/professionals/profile");
          if (res.ok) {
            const data = await res.json();
            if (!active) return;
            setProfile((prev) => ({
              ...prev,
              nombre: data.nombre || prev.nombre,
              apellido: data.apellido || prev.apellido,
              foto_perfil: data.foto_perfil || prev.foto_perfil,
              zonas: data.ubicacion_geografica || prev.zonas,
              trade:
                data.rol === "PROFESIONAL" && data.estado_validado
                  ? "Profesional"
                  : "Cuenta de Cliente",
              estado_validado: Boolean(data.estado_validado),
              estado_auditoria: data.estado_auditoria || null,
              motivo_rechazo: data.motivo_rechazo || null,
              tiene_solicitud: Boolean(data.tiene_solicitud),
              rol: data.rol || prev.rol,
            }));
          }
        } catch {
          if (__DEV__) {
            console.log("Error al cargar el perfil.");
          }
        } finally {
          if (active) setProfileLoaded(true);
        }
      };

      const fetchSolicitudesCount = async () => {
        try {
          const res = await apiClient("/api/solicitudes/recibidas");
          if (res.ok) {
            const data = await res.json();
            if (!active) return;
            const list = data.data || [];
            const pendientes = list.filter(
              (s: any) => s.estado === "PENDIENTE",
            );
            setSolicitudesCount(pendientes.length);
          }
        } catch (e) {
          if (__DEV__) {
            console.log("Error al cargar contador de solicitudes:", e);
          }
        } finally {
          if (active) setSolicitudesCountLoaded(true);
        }
      };

      const loadServices = async () => {
        if (active) setIsRefreshingServices(false);

        try {
          // Devuelve la copia local al instante (si existe) y revalida atrás.
          const list = await getServices();
          if (!active) return;
          setServices(list);

          const pending = getPendingServicesRevalidation();
          if (pending) {
            setIsRefreshingServices(true);
            void pending.finally(() => {
              if (active) setIsRefreshingServices(false);
            });
          }
        } catch (e) {
          if (__DEV__) {
            console.log("Error al cargar servicios:", e);
          }
        } finally {
          if (active) setServicesLoaded(true);
        }
      };

      fetchProfile();
      loadServices();
      fetchSolicitudesCount();

      return () => {
        active = false;
      };
    }, [usuario?.id]),
  );

  useEffect(() => {
    const changedSub = DeviceEventEmitter.addListener(
      "servicesChanged",
      async () => {
        const list = await getServices();
        setServices(list);
      },
    );
    const syncedSub = DeviceEventEmitter.addListener("servicesSynced", () => {
      setIsRefreshingServices(false);
    });

    return () => {
      changedSub.remove();
      syncedSub.remove();
    };
  }, []);

  const activeServicesCount = services.filter((s) => s.servicio_activo).length;

  const isAprobado =
    profile.estado_validado && profile.estado_auditoria === "APROBADO";
  const isPendiente =
    profile.tiene_solicitud && profile.estado_auditoria === "PENDIENTE";
  const isRechazado =
    profile.tiene_solicitud && profile.estado_auditoria === "RECHAZADO";
  const isClienteSinSolicitud =
    !profile.tiene_solicitud && !isProfesional(usuario?.rol);

  const isProfileReady = profileLoaded;
  const showServicesSkeleton = isAprobado && !servicesLoaded;
  const showCountSkeleton = isAprobado && !solicitudesCountLoaded;
  // Mientras el perfil no está listo no montamos las tarjetas reales: el
  // header muestra el skeleton neutro y evitamos un doble swap de layout.
  const canRenderServicesList =
    isProfileReady && isAprobado && !showServicesSkeleton;

  const handleSelectService = useCallback((srv: ServicioPublicadoItem) => {
    setSelectedServiceForDetail(srv);
  }, []);

  const handleEditService = useCallback(
    (srv: ServicioPublicadoItem) => {
      router.push({
        pathname: "/create-service",
        params: { serviceId: srv.id },
      });
    },
    [router],
  );

  const handleTogglePause = useCallback(async (srv: ServicioPublicadoItem) => {
    try {
      await toggleServiceStatus(srv.id);
    } catch (err: any) {
      AppAlert.alert("Límite de Servicios Activos", err.message);
    }
  }, []);

  const handleDeleteService = useCallback((srv: ServicioPublicadoItem) => {
    setServiceToDelete(srv);
  }, []);

  const renderServiceItem = useCallback(
    ({ item }: { item: ServicioPublicadoItem }) =>
      isAprobado ? (
        <View style={{ paddingHorizontal: 16 }}>
          <ServiceCard
            service={item}
            onPress={handleSelectService}
            onEdit={handleEditService}
            onTogglePause={handleTogglePause}
            onDelete={handleDeleteService}
          />
        </View>
      ) : null,
    [
      handleDeleteService,
      handleEditService,
      handleSelectService,
      handleTogglePause,
      isAprobado,
    ],
  );

  const keyExtractor = useCallback(
    (item: ServicioPublicadoItem) => item.id,
    [],
  );

  const FigmaActionCard = ({
    icon,
    title,
    subtitle,
    onPress,
    iconColor,
    buttonText,
  }: any) => (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
      <View style={styles.cardHeader}>
        <Ionicons name={icon} size={20} color={iconColor} />
        <Text style={[styles.cardTitle, { color: colors.text }]}>{title}</Text>
      </View>
      <View style={{ padding: 16, paddingTop: 0 }}>
        <Text
          style={{
            color: colors.textSecondary,
            marginBottom: 16,
            lineHeight: 20,
          }}
        >
          {subtitle}
        </Text>
        <TouchableOpacity
          style={[styles.primaryButton, { backgroundColor: iconColor }]}
          onPress={onPress}
        >
          <Text style={styles.primaryButtonText}>{buttonText}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SettingsHeader title="Detalles de la Cuenta" />

      <FlatList
        data={canRenderServicesList ? services : []}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ paddingBottom: 40 }}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={Platform.OS === "android"}
        ListHeaderComponent={
          <View style={{ padding: 16 }}>
            {/* Tarjeta de Perfil: visible al instante con la sesión cacheada */}
            <View
              style={[
                styles.profileCard,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <UserAvatar
                uri={profile.foto_perfil}
                name={`${profile.nombre} ${profile.apellido}`}
                size={72}
                style={styles.avatar}
              />
              <View style={styles.profileDetails}>
                <View style={styles.nameRow}>
                  <Text
                    style={[styles.profileName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {profile.nombre} {profile.apellido}
                  </Text>

                  {/* Badges de Auditoría y Verificación */}
                  {!isProfileReady ? (
                    <SkeletonInline
                      color={colors.backgroundSelected}
                      width={84}
                      height={20}
                      enabled={!reduceMotion}
                    />
                  ) : (
                    <>
                      {isAprobado && (
                        <View
                          style={[
                            styles.badgeContainer,
                            {
                              backgroundColor:
                                (colors as any).successBg ||
                                "rgba(14, 159, 110, 0.15)",
                            },
                          ]}
                        >
                          <Ionicons
                            name="checkmark-circle"
                            size={14}
                            color={(colors as any).success || "#0E9F6E"}
                          />
                          <Text
                            style={[
                              styles.badgeText,
                              { color: (colors as any).success || "#0E9F6E" },
                            ]}
                          >
                            Aprobado
                          </Text>
                        </View>
                      )}

                      {isPendiente && (
                        <View
                          style={[
                            styles.badgeContainer,
                            {
                              backgroundColor:
                                (colors as any).warningBg ||
                                "rgba(217, 119, 6, 0.15)",
                            },
                          ]}
                        >
                          <Ionicons
                            name="time"
                            size={14}
                            color={(colors as any).warning || "#D97706"}
                          />
                          <Text
                            style={[
                              styles.badgeText,
                              { color: (colors as any).warning || "#D97706" },
                            ]}
                          >
                            Pendiente
                          </Text>
                        </View>
                      )}

                      {isRechazado && (
                        <View
                          style={[
                            styles.badgeContainer,
                            { backgroundColor: "rgba(220, 38, 38, 0.15)" },
                          ]}
                        >
                          <Ionicons
                            name="close-circle"
                            size={14}
                            color="#DC2626"
                          />
                          <Text
                            style={[styles.badgeText, { color: "#DC2626" }]}
                          >
                            Rechazado
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </View>

                <Text
                  style={[styles.profileTrade, { color: colors.textSecondary }]}
                >
                  {isAprobado
                    ? `${profile.trade} • ${profile.zonas}`
                    : "Cuenta de Cliente"}
                </Text>

                <TouchableOpacity
                  style={[styles.editButton, { borderColor: colors.primary }]}
                  onPress={() => router.push("/edit-profile")}
                >
                  <Ionicons
                    name="create-outline"
                    size={16}
                    color={colors.primary}
                  />
                  <Text
                    style={[styles.editButtonText, { color: colors.primary }]}
                  >
                    Editar Perfil
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {!isProfileReady && (
              <SkeletonAccountDetailsBody
                colors={colors}
                isDark={isDark}
                highContrast={highContrast}
              />
            )}

            {/* CASO 1: Solicitud en Estado Pendiente de Auditoría */}
            {isProfileReady && isPendiente && (
              <View style={styles.statusSectionContainer}>
                <View style={styles.pendingCard}>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.pendingIconBubble}>
                      <Ionicons name="time" size={24} color="#D97706" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pendingTitle}>
                        Solicitud en Revisión
                      </Text>
                      <Text style={styles.pendingStatusBadge}>
                        En proceso de auditoría
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.pendingMessage}>
                    Tus documentos de identidad, oficios y situación fiscal han
                    sido recibidos y se encuentran en proceso de verificación
                    por el equipo de administración.
                  </Text>

                  <View style={styles.infoRowNotice}>
                    <Ionicons
                      name="information-circle-outline"
                      size={18}
                      color="#92400E"
                    />
                    <Text style={styles.infoRowText}>
                      Mientras tu legajo se encuentra en revisión, tu perfil
                      opera como cliente común. Una vez aprobado, podrás
                      publicar y ofrecer servicios.
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* CASO 2: Solicitud Rechazada */}
            {isProfileReady && isRechazado && (
              <View style={styles.statusSectionContainer}>
                <View style={styles.rejectedCard}>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.rejectedIconBubble}>
                      <Ionicons name="alert-circle" size={24} color="#DC2626" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rejectedTitle}>
                        Solicitud Rechazada
                      </Text>
                      <Text style={styles.rejectedStatusBadge}>
                        Requiere corrección de documentos
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.rejectedIntro}>
                    Tu solicitud para registrarte como profesional fue revisada
                    y rechazada por el siguiente motivo:
                  </Text>

                  <View style={styles.reasonContainer}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={16}
                      color="#991B1B"
                    />
                    <Text style={styles.reasonText}>
                      {profile.motivo_rechazo ||
                        "La documentación cargada no cumple con los requisitos o es ilegible."}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => router.push("/onboarding")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="refresh" size={18} color="#FFFFFF" />
                    <Text style={styles.retryButtonText}>
                      Corregir y Reenviar Documentación
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* CASO 3: Cliente normal que aún no inició Onboarding */}
            {isProfileReady && isClienteSinSolicitud && (
              <>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: colors.primary, marginTop: 8 },
                  ]}
                >
                  TUS SERVICIOS
                </Text>
                <FigmaActionCard
                  icon="list-outline"
                  title="Historial de Solicitudes"
                  subtitle="Visualiza el estado de los servicios que has solicitado a los profesionales."
                  iconColor={(colors as any).info || "#1A73E8"}
                  buttonText="Ver Mis Solicitudes"

                  onPress={() => router.push("/mis-solicitudes")}
                />

                <Text
                  style={[
                    styles.sectionTitle,
                    { color: colors.primary, marginTop: 8 },
                  ]}
                >
                  CONVIÉRTETE EN EXPERTO
                </Text>
                <FigmaActionCard
                  icon="star-outline"
                  title="Ofrece tus Servicios"
                  subtitle="Regístrate como profesional para validar tu identidad, cargar tu matrícula y empezar a ganar dinero."
                  iconColor={colors.primary}
                  buttonText="Registro Profesional"
                  onPress={() => router.push("/onboarding")}
                />
              </>
            )}

            {/* CASO 4: Profesional Validado y Aprobado */}
            {isProfileReady && isAprobado && (
              <>
                <TouchableOpacity
                  style={[
                    styles.createButton,
                    { backgroundColor: colors.primary },
                  ]}
                  onPress={() => {
                    if (activeServicesCount >= MAX_ACTIVE_SERVICES) {
                      AppAlert.alert(
                        "Límite de Servicios Activos Alcanzado",
                        `Has alcanzado el límite inicial de ${MAX_ACTIVE_SERVICES} servicios activos. Puedes publicar nuevos servicios guardándolos como pausados, o pausar uno existente primero.`,
                        [
                          { text: "Cancelar", style: "cancel" },
                          {
                            text: "Crear de todas formas",
                            onPress: () => router.push("/create-service"),
                          },
                        ],
                      );
                    } else {
                      router.push("/create-service");
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={24}
                    color="#FFF"
                    style={styles.buttonIcon}
                  />
                  <Text style={styles.createButtonText}>
                    Crear Nuevo Servicio
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={{
                    backgroundColor: colors.backgroundElement,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.backgroundSelected || "#334155",
                    flexDirection: "row",
                    alignItems: "flex-start",
                    padding: 16,
                    marginTop: 12,
                    marginBottom: 16,
                    gap: 12,
                  }}
                  onPress={() => router.push("/solicitudes" as any)}
                  activeOpacity={0.85}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      backgroundColor: "rgba(255, 183, 77, 0.15)",
                      justifyContent: "center",
                      alignItems: "center",
                      flexShrink: 0,
                      marginTop: 2,
                    }}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color="#FFB74D"
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 16,
                        fontWeight: "bold",
                      }}
                    >
                      Solicitudes de Trabajo
                    </Text>
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 12,
                        marginTop: 2,
                        marginBottom: 10,
                      }}
                    >
                      Gestiona propuestas y clientes
                    </Text>

                    <View
                      style={{
                        alignSelf: "flex-start",
                        backgroundColor: "rgba(251, 191, 36, 0.15)",
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 20,
                        borderWidth: 1,
                        borderColor: "rgba(251, 191, 36, 0.4)",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Ionicons
                        name="notifications-outline"
                        size={13}
                        color="#FBBF24"
                      />
                      {showCountSkeleton ? (
                        <SkeletonInline
                          color="rgba(251, 191, 36, 0.35)"
                          width={52}
                          height={12}
                          enabled={!reduceMotion}
                        />
                      ) : (
                        <Text
                          style={{
                            color: "#FBBF24",
                            fontSize: 12,
                            fontWeight: "bold",
                          }}
                        >
                          {solicitudesCount}{" "}
                          {solicitudesCount === 1 ? "nueva" : "nuevas"}
                        </Text>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>

                <View style={styles.servicesHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.primary, marginBottom: 0, marginLeft: 0 },
                    ]}
                  >
                    MIS SERVICIOS PUBLICADOS
                  </Text>

                  <View style={styles.servicesHeaderActions}>
                    {isRefreshingServices && (
                      <SkeletonInline
                        color={colors.backgroundSelected}
                        width={48}
                        height={6}
                        enabled={!reduceMotion}
                      />
                    )}

                    <View
                      style={[
                        styles.counterPill,
                        {
                          backgroundColor:
                            activeServicesCount >= MAX_ACTIVE_SERVICES
                              ? "rgba(239, 68, 68, 0.12)"
                              : isDark
                                ? "rgba(255, 183, 77, 0.15)"
                                : "rgba(255, 140, 0, 0.1)",
                          borderColor:
                            activeServicesCount >= MAX_ACTIVE_SERVICES
                              ? "#EF4444"
                              : colors.primary,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          activeServicesCount >= MAX_ACTIVE_SERVICES
                            ? "alert-circle"
                            : "layers-outline"
                        }
                        size={12}
                        color={
                          activeServicesCount >= MAX_ACTIVE_SERVICES
                            ? "#EF4444"
                            : colors.primary
                        }
                      />
                      {!servicesLoaded ? (
                        <SkeletonInline
                          color={colors.backgroundSelected}
                          width={52}
                          height={10}
                          enabled={!reduceMotion}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.counterPillText,
                            {
                              color:
                                activeServicesCount >= MAX_ACTIVE_SERVICES
                                  ? "#EF4444"
                                  : colors.primary,
                            },
                          ]}
                        >
                          {activeServicesCount}/{MAX_ACTIVE_SERVICES} activos
                        </Text>
                      )}
                    </View>
                  </View>
                </View>

                {showServicesSkeleton ? (
                  <SkeletonAccountServiceList
                    colors={colors}
                    isDark={isDark}
                    highContrast={highContrast}
                    rows={2}
                    style={{ marginTop: 16 }}
                  />
                ) : services.length === 0 && (
                  <View
                    style={[
                      styles.emptyServicesCard,
                      {
                        backgroundColor: colors.backgroundElement,
                        borderColor: isDark ? "#2A3649" : "#E2E8F0",
                      },
                    ]}
                  >
                    <Ionicons
                      name="briefcase-outline"
                      size={36}
                      color={colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.emptyServicesTitle,
                        { color: colors.text },
                      ]}
                    >
                      Sin servicios publicados
                    </Text>
                    <Text
                      style={[
                        styles.emptyServicesSubtitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Publica tus tarifas y tiempos para que los clientes te
                      contraten directamente sin consultas previas.
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
        }
        renderItem={renderServiceItem}
      />

      {selectedServiceForDetail && (
        <React.Suspense fallback={null}>
          <ServiceDetailModal
            visible={Boolean(selectedServiceForDetail)}
            service={selectedServiceForDetail}
            isClientView={false}
            onClose={() => setSelectedServiceForDetail(null)}
            onEditService={(srv) => {
              setSelectedServiceForDetail(null);
              router.push({
                pathname: "/create-service",
                params: { serviceId: srv.id },
              });
            }}
            onDeleteService={(srv) => {
              setServiceToDelete(srv);
            }}
          />
        </React.Suspense>
      )}

      <ConfirmDeleteModal
        visible={Boolean(serviceToDelete)}
        serviceTitle={serviceToDelete?.titulo_servicio}
        isDeleting={isDeletingService}
        onCancel={() => setServiceToDelete(null)}
        onConfirm={async () => {
          if (!serviceToDelete) return;
          setIsDeletingService(true);
          try {
            await deleteService(serviceToDelete.id);
            setServiceToDelete(null);
            setSelectedServiceForDetail(null);
          } catch (err: any) {
            if (Platform.OS === "web") {
              window.alert(err.message || "No se pudo eliminar el servicio.");
            } else {
              AppAlert.alert(
                "Error",
                err.message || "No se pudo eliminar el servicio.",
              );
            }
          } finally {
            setIsDeletingService(false);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  card: {
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 24,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 12,
    marginLeft: 8,
    letterSpacing: 1,
  },

  profileCard: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 24,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: "#E0E1E6",
  },
  profileDetails: { flex: 1, marginLeft: 16, justifyContent: "center" },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 8,
  },
  profileName: { fontSize: 17, fontWeight: "700", flex: 1 },

  badgeContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },

  profileTrade: { fontSize: 13, marginBottom: 12 },
  editButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 6,
    alignSelf: "flex-start",
  },
  editButtonText: { fontSize: 13, fontWeight: "700" },

  createButton: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    marginBottom: 16,
  },
  buttonIcon: { marginRight: 8 },
  createButtonText: { color: "#FFF", fontSize: 16, fontWeight: "800" },

  primaryButton: { padding: 14, borderRadius: 12, alignItems: "center" },
  primaryButtonText: { color: "#FFF", fontSize: 15, fontWeight: "700" },

  statusSectionContainer: {
    marginBottom: 20,
  },

  // Tarjeta Pendiente
  pendingCard: {
    backgroundColor: "#FFFBEB",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#FDE68A",
    padding: 16,
    shadowColor: "#D97706",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  pendingIconBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  pendingTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#92400E",
  },
  pendingStatusBadge: {
    fontSize: 12,
    color: "#B45309",
    fontWeight: "600",
  },
  pendingMessage: {
    fontSize: 13,
    color: "#78350F",
    lineHeight: 19,
    marginBottom: 12,
  },
  infoRowNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FEF3C7",
    padding: 10,
    borderRadius: 10,
    gap: 8,
  },
  infoRowText: {
    fontSize: 12,
    color: "#92400E",
    flex: 1,
    lineHeight: 16,
  },

  // Tarjeta Rechazado
  rejectedCard: {
    backgroundColor: "#FEF2F2",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#FECACA",
    padding: 16,
    shadowColor: "#DC2626",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  rejectedIconBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  rejectedTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#991B1B",
  },
  rejectedStatusBadge: {
    fontSize: 12,
    color: "#B91C1C",
    fontWeight: "600",
  },
  rejectedIntro: {
    fontSize: 13,
    color: "#7F1D1D",
    lineHeight: 18,
    marginBottom: 10,
  },
  reasonContainer: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    padding: 12,
    borderRadius: 10,
    gap: 8,
    marginBottom: 14,
  },
  reasonText: {
    fontSize: 13,
    color: "#991B1B",
    fontWeight: "600",
    flex: 1,
    lineHeight: 18,
  },
  retryButton: {
    backgroundColor: "#DC2626",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 8,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  servicesHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 12,
  },
  servicesHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  counterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
    borderWidth: 1,
  },
  counterPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  emptyServicesCard: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginBottom: 16,
  },
  emptyServicesTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 4,
  },
  emptyServicesSubtitle: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
  },
});
