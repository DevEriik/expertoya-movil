import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useLocation } from "@/hooks/useLocation";
import { useSolicitudesRealtime } from "@/hooks/useSolicitudesRealtime";
import { useIsFocused, useRouter } from "@/navigation/routerCompat";
import { apiClient } from "@/utils/api";
import { isProfesional } from "@/utils/roles";
import {
  getSolicitudesRealtimeEstado,
  type SolicitudesRealtimeEstado,
} from "@/utils/solicitudesRealtime";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Image,
  InteractionManager,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { AppStateStatus } from "react-native";
import { HeroIA } from "../../components/inicio/HeroIA";
import { PagosSeguros } from "../../components/inicio/pagosSeguros";

// El modal de perfil arrastra calendario y servicios: se evalúa al abrirlo.
const ProfilePreviewModal = React.lazy(
  () => import("@/components/ProfilePreviewModal"),
);

interface ProfesionItem {
  _id: string;
  nombre: string;
}

interface ProfesionalDestacado {
  _id: string;
  usuario: {
    _id: string;
    nombre: string;
    apellido: string;
    fotoPerfil?: string;
    calificacionPromedio?: number;
    ubicacion?: { direccion?: string };
  };
  profesiones: ProfesionItem[];
  descripcion?: string;
  descripcion_perfil?: string;
  experiencia?: number | null;
  aniosExperiencia?: number | null;
  matricula?: string | null;
  matriculaVerificada?: boolean;
  verificado?: boolean;
  horarios?: {
    id?: string;
    dia_semana: number;
    hora_inicio: string;
    hora_fin: string;
  }[];
  tarifaBase?: number;
  distanciaKm?: number;
}

const OFICIOS_FALLBACK: ProfesionItem[] = [
  { _id: "plomero", nombre: "Plomero" },
  { _id: "gasista", nombre: "Gasista" },
  { _id: "electricista", nombre: "Electricista" },
  { _id: "albanil", nombre: "Albañil" },
  { _id: "pintor", nombre: "Pintor" },
  { _id: "cerrajero", nombre: "Cerrajero" },
];

function getOficioVisual(
  nombre: string,
  isDark: boolean,
): { icon: string; accent: string; badgeBg: string } {
  const norm = nombre
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const brandOrange = isDark ? "#FFB74D" : "#FF8C00";
  const brandTeal = isDark ? "#33EFA5" : "#00BFA5";
  const brandIndigo = isDark ? "#93C5FD" : "#283593";

  if (norm.includes("plom")) {
    return {
      icon: "water-outline",
      accent: brandTeal,
      badgeBg: isDark ? "rgba(51, 239, 165, 0.14)" : "rgba(0, 191, 165, 0.12)",
    };
  }
  if (norm.includes("gas") || norm.includes("alban") || norm.includes("pint")) {
    return {
      icon: norm.includes("gas")
        ? "flame-outline"
        : norm.includes("pint")
          ? "color-palette-outline"
          : "construct-outline",
      accent: brandOrange,
      badgeBg: isDark ? "rgba(255, 183, 77, 0.15)" : "rgba(255, 140, 0, 0.12)",
    };
  }
  if (norm.includes("electr") || norm.includes("cerraj")) {
    return {
      icon: norm.includes("electr") ? "flash-outline" : "key-outline",
      accent: brandIndigo,
      badgeBg: isDark ? "rgba(147, 197, 253, 0.15)" : "rgba(40, 53, 147, 0.10)",
    };
  }
  return {
    icon: "briefcase-outline",
    accent: brandOrange,
    badgeBg: isDark ? "rgba(255, 183, 77, 0.15)" : "rgba(255, 140, 0, 0.12)",
  };
}

function AnimatedScaleCard({
  children,
  onPress,
  style,
  containerStyle,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: any;
  containerStyle?: any;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.96,
      useNativeDriver: true,
      speed: 30,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 25,
      bounciness: 6,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={containerStyle}
    >
      <Animated.View style={[style, { transform: [{ scale: scaleAnim }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export default function InicioScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { isDarkMode, scaleFont } = useAccessibility();
  const { usuario } = useAuth();
  const { coords, getCurrentLocation } = useLocation();

  const isFocused = useIsFocused();
  const [appActiva, setAppActiva] = useState(
    () => AppState.currentState === "active",
  );
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;

  const [refreshing, setRefreshing] = useState(false);
  const [oficios, setOficios] = useState<ProfesionItem[]>(OFICIOS_FALLBACK);
  const [destacados, setDestacados] = useState<ProfesionalDestacado[]>([]);
  const [loadingPros, setLoadingPros] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [solicitudesPendientes, setSolicitudesPendientes] = useState<number>(0);
  const [realtimeConectado, setRealtimeConectado] = useState(
    () => getSolicitudesRealtimeEstado() === "connected",
  );

  const cargandoRef = useRef(false);
  const realtimeConectadoRef = useRef(realtimeConectado);
  realtimeConectadoRef.current = realtimeConectado;
  const contadorInicializadoRef = useRef(false);
  const recargaPendienteRef = useRef(false);
  const coordsRef = useRef(coords);
  coordsRef.current = coords;

  const [selectedPro, setSelectedPro] = useState<ProfesionalDestacado | null>(
    null,
  );
  const [showProModal, setShowProModal] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  // Tokens del Manual de Identidad Visual
  const bgBase = isDarkMode ? "#121826" : "#FDFCF4";
  const surfaceBg = isDarkMode ? "#1F2937" : "#FFFFFF";
  const accentPrimary = isDarkMode ? "#FFB74D" : "#FF8C00";
  const accentTeal = isDarkMode ? "#33EFA5" : "#00BFA5";
  const textPrimary = isDarkMode ? "#F8FAFC" : "#283593";
  const textMuted = isDarkMode ? "#94A3B8" : "#475569";
  const borderSubtle = isDarkMode ? "#334155" : "#E2E8F0";
  const ctaTextColor = isDarkMode ? "#121826" : "#FFFFFF";

  const usuarioEsProfesional =
    isProfesional(usuario?.rol) ||
    Boolean((usuario as any)?.esProfesional || (usuario as any)?.profesionalId);

  const actualizarContadorSolicitudes = useCallback(async () => {
    if (!usuarioEsProfesional) return;
    try {
      const solRes = await apiClient("/api/solicitudes/recibidas");
      if (!solRes.ok) return;
      const solData = await solRes.json();
      const listaSol = Array.isArray(solData?.data ?? solData)
        ? (solData?.data ?? solData)
        : [];
      const pendientes = listaSol.filter(
        (s: any) => String(s?.estado || "").toUpperCase() === "PENDIENTE",
      ).length;
      contadorInicializadoRef.current = true;
      setSolicitudesPendientes(pendientes);
    } catch {
      // Mantiene el último valor conocido sin romper la UI
    }
  }, [usuarioEsProfesional]);

  const cargarDatosHome = useCallback(async () => {
    if (cargandoRef.current) {
      // Si las coordenadas llegan mientras el primer fetch está en vuelo,
      // repetimos la carga al terminar para refinar los resultados.
      recargaPendienteRef.current = true;
      return;
    }
    cargandoRef.current = true;
    setActualizando(true);

    const ultimasCoords = coordsRef.current;
    const params = new URLSearchParams();
    if (ultimasCoords?.lat && ultimasCoords?.lng) {
      params.append("lat", String(ultimasCoords.lat));
      params.append("lng", String(ultimasCoords.lng));
    }
    const query = params.toString() ? `?${params.toString()}` : "";

    const cargarOficios = async () => {
      const profRes = await apiClient("/api/profesiones");
      if (!profRes.ok) return;
      const data = await profRes.json();
      const lista = data?.data ?? data;
      if (Array.isArray(lista) && lista.length > 0) {
        setOficios(lista.slice(0, 8));
      }
    };

    const cargarDestacados = async () => {
      const prosRes = await apiClient(`/api/profesionales/buscar${query}`);
      if (!prosRes.ok) return;
      const data = await prosRes.json();
      const lista: ProfesionalDestacado[] = Array.isArray(data?.data ?? data)
        ? (data?.data ?? data)
        : [];

      const ordenados = [...lista]
        .filter((p) => p?.usuario?._id !== usuario?.id)
        .sort((a, b) => {
          const verA =
            a.matriculaVerificada || a.verificado || a.matricula ? 1 : 0;
          const verB =
            b.matriculaVerificada || b.verificado || b.matricula ? 1 : 0;
          if (verB !== verA) return verB - verA;
          const calA = a.usuario?.calificacionPromedio ?? 0;
          const calB = b.usuario?.calificacionPromedio ?? 0;
          return calB - calA;
        })
        .slice(0, 8);

      setDestacados(ordenados);
    };

    // Las tres cargas son independientes: si una falla, las demás se muestran
    // igual y el Home no queda bloqueado.
    const tareas: Promise<unknown>[] = [cargarOficios(), cargarDestacados()];

    // El contador completo solo se pide por red si el socket no está
    // conectado o si todavía no tenemos un valor inicial.
    if (
      usuarioEsProfesional &&
      (!realtimeConectadoRef.current || !contadorInicializadoRef.current)
    ) {
      tareas.push(actualizarContadorSolicitudes());
    }

    const resultados = await Promise.allSettled(tareas);
    resultados.forEach((resultado, index) => {
      if (resultado.status === "rejected") {
        console.warn(
          `Home: falló la carga parcial #${index}`,
          resultado.reason,
        );
      }
    });

    setLoadingPros(false);
    setActualizando(false);
    cargandoRef.current = false;

    if (recargaPendienteRef.current) {
      recargaPendienteRef.current = false;
      void cargarDatosHome();
    }
  }, [
    actualizarContadorSolicitudes,
    usuario?.id,
    usuarioEsProfesional,
  ]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  useEffect(() => {
    cargarDatosHome();
  }, [cargarDatosHome, coords?.lat, coords?.lng]);

  // Carga silenciosa: solo consulta el GPS si el permiso ya estaba concedido.
  // Se difiere para no competir con el primer render ni abrir diálogos.
  useEffect(() => {
    if (!isFocused) return;

    const task = InteractionManager.runAfterInteractions(() => {
      void getCurrentLocation({ requestPermission: false });
    });

    return () => task.cancel();
  }, [getCurrentLocation, isFocused]);

  // Contador de pendientes en tiempo real a través del socket compartido:
  // no descarga la lista completa de solicitudes.
  useSolicitudesRealtime({
    enabled: usuarioEsProfesional,
    onContador: (pendientes) => {
      contadorInicializadoRef.current = true;
      setSolicitudesPendientes(pendientes);
    },
    onEstado: (estado: SolicitudesRealtimeEstado) => {
      setRealtimeConectado(estado === "connected");
    },
  });

  // Respaldo únicamente cuando el socket está caído, la pantalla está
  // enfocada y la app está en foreground.
  useEffect(() => {
    if (!usuarioEsProfesional) return;
    if (!isFocused || !appActiva || realtimeConectado) return;

    void actualizarContadorSolicitudes();
    const interval = setInterval(() => {
      void actualizarContadorSolicitudes();
    }, 60_000);

    return () => clearInterval(interval);
  }, [
    actualizarContadorSolicitudes,
    appActiva,
    isFocused,
    realtimeConectado,
    usuarioEsProfesional,
  ]);

  // Al volver a foreground se refresca el Home; en background no se hace nada.
  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      (next: AppStateStatus) => {
        const estabaActiva = appStateRef.current === "active";
        appStateRef.current = next;
        setAppActiva(next === "active");

        if (next === "active" && !estabaActiva && isFocusedRef.current) {
          void getCurrentLocation({ requestPermission: false });
          void cargarDatosHome();
          if (usuarioEsProfesional) void actualizarContadorSolicitudes();
        }
      },
    );

    return () => subscription.remove();
  }, [
    actualizarContadorSolicitudes,
    cargarDatosHome,
    getCurrentLocation,
    usuarioEsProfesional,
  ]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await cargarDatosHome();
    setRefreshing(false);
  }, [cargarDatosHome]);

  const handleSelectOficio = (nombreOficio: string) => {
    router.push({
      pathname: "/(tabs)/search",
      params: { oficio: nombreOficio },
    });
  };

  const handleOpenProPreview = (pro: ProfesionalDestacado) => {
    // El modal se abre al instante con los datos de la tarjeta; los servicios
    // públicos se cargan bajo demanda dentro del modal.
    setSelectedPro(pro);
    setShowProModal(true);
  };

  const renderOficiosSection = () => (
    <Animated.View
      style={[
        styles.sectionWrapper,
        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <View style={styles.sectionHeaderRow}>
        <View>
          <Text
            style={[
              styles.sectionTitle,
              { color: textPrimary, fontSize: scaleFont(18) },
            ]}
          >
            Explorá por oficio
          </Text>
          <Text
            style={[
              styles.sectionSubtitle,
              { color: textMuted, fontSize: scaleFont(13) },
            ]}
          >
            Encontrá especialistas listos en tu zona
          </Text>
        </View>
        <Pressable
          onPress={() => router.push("/(tabs)/search")}
          style={styles.verTodosBtn}
        >
          <Text style={[styles.verTodosText, { color: accentPrimary }]}>
            Ver todos
          </Text>
          <Ionicons name="chevron-forward" size={15} color={accentPrimary} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.oficiosScrollContent}
      >
        {oficios.map((item) => {
          const visual = getOficioVisual(item.nombre, isDarkMode);
          return (
            <AnimatedScaleCard
              key={item._id}
              onPress={() => handleSelectOficio(item.nombre)}
              style={[
                styles.oficioCard,
                {
                  backgroundColor: surfaceBg,
                  borderColor: borderSubtle,
                },
              ]}
            >
              <View
                style={[
                  styles.oficioIconBadge,
                  { backgroundColor: visual.badgeBg },
                ]}
              >
                <Ionicons
                  name={visual.icon as any}
                  size={22}
                  color={visual.accent}
                />
              </View>
              <Text
                style={[
                  styles.oficioLabel,
                  { color: textPrimary, fontSize: scaleFont(13) },
                ]}
                numberOfLines={1}
              >
                {item.nombre}
              </Text>
            </AnimatedScaleCard>
          );
        })}
      </ScrollView>
    </Animated.View>
  );

  const renderDestacadosSection = () => (
    <Animated.View
      style={[
        styles.sectionWrapper,
        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <View style={styles.sectionHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.sectionTitle,
              { color: textPrimary, fontSize: scaleFont(18) },
            ]}
          >
            Profesionales destacados cerca tuyo
          </Text>
          <Text
            style={[
              styles.sectionSubtitle,
              { color: textMuted, fontSize: scaleFont(13) },
            ]}
          >
            {coords
              ? "Ordenados por cercanía, calificación y matrícula"
              : "Mejor valorados en Alto Valle"}
          </Text>
        </View>
        {actualizando && destacados.length > 0 && (
          <ActivityIndicator size="small" color={accentPrimary} />
        )}
      </View>

      {loadingPros && destacados.length === 0 ? (
        <View style={styles.proLoaderBox}>
          <ActivityIndicator size="small" color={accentPrimary} />
          <Text style={[styles.loaderText, { color: textMuted }]}>
            Cargando profesionales...
          </Text>
        </View>
      ) : destacados.length === 0 ? (
        <View
          style={[
            styles.emptyProsCard,
            {
              backgroundColor: surfaceBg,
              borderColor: borderSubtle,
            },
          ]}
        >
          <Ionicons name="people-outline" size={26} color={textMuted} />
          <Text style={[styles.emptyProsText, { color: textMuted }]}>
            Explorá el buscador para ver todos los profesionales disponibles.
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.prosScrollContent}
        >
          {destacados.map((pro) => {
            const esVerificado = Boolean(
              pro.matriculaVerificada || pro.verificado || pro.matricula,
            );
            const oficioPrincipal =
              pro.profesiones?.[0]?.nombre || "Profesional";
            const calificacion = pro.usuario?.calificacionPromedio ?? 5.0;
            const avatarUri =
              pro.usuario.fotoPerfil &&
              !(
                Platform.OS === "web" &&
                pro.usuario.fotoPerfil.startsWith("file://")
              )
                ? pro.usuario.fotoPerfil
                : `https://ui-avatars.com/api/?name=${encodeURIComponent(
                    `${pro.usuario.nombre} ${pro.usuario.apellido}`,
                  )}&background=FF8C00&color=fff`;

            return (
              <AnimatedScaleCard
                key={pro._id}
                onPress={() => handleOpenProPreview(pro)}
                style={[
                  styles.proCard,
                  {
                    backgroundColor: surfaceBg,
                    borderColor: borderSubtle,
                  },
                ]}
              >
                <View style={styles.proCardTop}>
                  <Image source={{ uri: avatarUri }} style={styles.proAvatar} />
                  <View
                    style={[
                      styles.proRatingPill,
                      {
                        backgroundColor: isDarkMode
                          ? "rgba(255, 183, 77, 0.16)"
                          : "rgba(255, 140, 0, 0.12)",
                      },
                    ]}
                  >
                    <Ionicons name="star" size={12} color={accentPrimary} />
                    <Text
                      style={[styles.proRatingText, { color: accentPrimary }]}
                    >
                      {calificacion.toFixed(1)}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    styles.proName,
                    { color: textPrimary, fontSize: scaleFont(15) },
                  ]}
                  numberOfLines={1}
                >
                  {pro.usuario.nombre} {pro.usuario.apellido}
                </Text>

                <Text
                  style={[
                    styles.proOficio,
                    { color: accentPrimary, fontSize: scaleFont(13) },
                  ]}
                  numberOfLines={1}
                >
                  {oficioPrincipal}
                </Text>

                <View style={styles.proBadgesRow}>
                  {esVerificado ? (
                    <View
                      style={[
                        styles.verifiedBadge,
                        {
                          backgroundColor: isDarkMode
                            ? "rgba(51, 239, 165, 0.14)"
                            : "rgba(0, 191, 165, 0.12)",
                        },
                      ]}
                    >
                      <Ionicons
                        name="shield-checkmark"
                        size={13}
                        color={accentTeal}
                      />
                      <Text
                        style={[styles.verifiedText, { color: accentTeal }]}
                      >
                        Matrícula verificada
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.distanceBadge,
                        {
                          backgroundColor: isDarkMode
                            ? "rgba(148, 163, 184, 0.14)"
                            : "#F1F5F9",
                        },
                      ]}
                    >
                      <Ionicons
                        name="location-outline"
                        size={12}
                        color={textMuted}
                      />
                      <Text style={[styles.distanceText, { color: textMuted }]}>
                        {pro.distanciaKm !== undefined
                          ? `A ${pro.distanciaKm.toFixed(1)} km`
                          : "Zona Alto Valle"}
                      </Text>
                    </View>
                  )}
                </View>
              </AnimatedScaleCard>
            );
          })}
        </ScrollView>
      )}
    </Animated.View>
  );

  const renderPanelProfesional = () => (
    <Animated.View
      style={[
        styles.sectionWrapper,
        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <View
        style={[
          styles.proDashboardCard,
          {
            backgroundColor: surfaceBg,
            borderColor: accentPrimary,
          },
        ]}
      >
        <View style={styles.proDashboardHeader}>
          <View
            style={[
              styles.roleIconCircle,
              {
                backgroundColor: isDarkMode
                  ? "rgba(255, 183, 77, 0.16)"
                  : "rgba(255, 140, 0, 0.12)",
              },
            ]}
          >
            <Ionicons name="briefcase" size={22} color={accentPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.roleCardTitle,
                { color: textPrimary, fontSize: scaleFont(17) },
              ]}
            >
              Panel de Profesional
            </Text>
            <Text
              style={[
                styles.roleCardSubtitle,
                { color: textMuted, fontSize: scaleFont(13) },
              ]}
            >
              {solicitudesPendientes > 0
                ? `Tenés ${solicitudesPendientes} solicitud${
                    solicitudesPendientes > 1 ? "es" : ""
                  } pendiente${solicitudesPendientes > 1 ? "s" : ""} en vivo`
                : "Administrá tus servicios publicados y solicitudes recibidas"}
            </Text>
          </View>
        </View>

        <AnimatedScaleCard
          onPress={() => router.push("/account-details")}
          style={[
            styles.proServicesFullButton,
            { backgroundColor: accentPrimary },
          ]}
        >
          <Ionicons name="layers-outline" size={18} color={ctaTextColor} />
          <Text style={[styles.proPrimaryActionText, { color: ctaTextColor }]}>
            Gestionar mis servicios
          </Text>
        </AnimatedScaleCard>

        <AnimatedScaleCard
          onPress={() => router.push("/solicitudes" as any)}
          style={[
            styles.proSolicitudesButton,
            {
              backgroundColor: bgBase,
              borderColor:
                solicitudesPendientes > 0 ? accentTeal : borderSubtle,
            },
          ]}
        >
          <View style={styles.solicitudesLeft}>
            <Ionicons
              name="document-text-outline"
              size={18}
              color={solicitudesPendientes > 0 ? accentTeal : accentPrimary}
            />
            <Text style={[styles.solicitudesLabel, { color: textPrimary }]}>
              SOLICITUDES
            </Text>
          </View>

          <View
            style={[
              styles.liveCounterPill,
              {
                backgroundColor:
                  solicitudesPendientes > 0
                    ? isDarkMode
                      ? "rgba(51, 239, 165, 0.16)"
                      : "rgba(0, 191, 165, 0.14)"
                    : isDarkMode
                      ? "rgba(148, 163, 184, 0.16)"
                      : "#E2E8F0",
              },
            ]}
          >
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor:
                    solicitudesPendientes > 0 ? accentTeal : textMuted,
                },
              ]}
            />
            <Text
              style={[
                styles.liveCounterText,
                {
                  color: solicitudesPendientes > 0 ? accentTeal : textMuted,
                },
              ]}
            >
              {solicitudesPendientes}
            </Text>
          </View>
        </AnimatedScaleCard>
      </View>
    </Animated.View>
  );

  const renderBannerCliente = () => (
    <View style={styles.roleSectionContainer}>
      <AnimatedScaleCard
        onPress={() => router.push("/onboarding")}
        style={[
          styles.promoBannerCard,
          {
            backgroundColor: surfaceBg,
            borderColor: accentPrimary,
          },
        ]}
      >
        <View style={[styles.promoBadge, { backgroundColor: accentPrimary }]}>
          <Ionicons name="sparkles" size={13} color={ctaTextColor} />
          <Text style={[styles.promoBadgeText, { color: ctaTextColor }]}>
            SUMATE COMO EXPERTO
          </Text>
        </View>

        <Text
          style={[
            styles.promoTitle,
            { color: textPrimary, fontSize: scaleFont(18) },
          ]}
        >
          ¿Ofrecés un oficio? Sumate a ExpertoYa y conseguí clientes en tu zona
        </Text>

        <Text
          style={[
            styles.promoDescription,
            { color: textMuted, fontSize: scaleFont(13) },
          ]}
        >
          Publicá tus servicios, recibí solicitudes verificadas y cobrá de forma
          segura sin intermediarios.
        </Text>

        <View
          style={[styles.promoCtaButton, { backgroundColor: accentPrimary }]}
        >
          <Text style={[styles.promoCtaText, { color: ctaTextColor }]}>
            Registrarme como profesional
          </Text>
          <Ionicons name="arrow-forward" size={16} color={ctaTextColor} />
        </View>
      </AnimatedScaleCard>
    </View>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: bgBase }]}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={accentPrimary}
        />
      }
    >
      <HeroIA />

      {renderOficiosSection()}

      {usuarioEsProfesional ? (
        <>
          {renderPanelProfesional()}
          <PagosSeguros />
          {renderDestacadosSection()}
        </>
      ) : (
        <>
          {renderDestacadosSection()}
          <PagosSeguros />
          {renderBannerCliente()}
        </>
      )}

      {selectedPro && (
        <React.Suspense fallback={null}>
          <ProfilePreviewModal
            visible={showProModal}
            onClose={() => setShowProModal(false)}
            profesionalId={selectedPro._id}
            nombre={selectedPro.usuario.nombre}
            apellido={selectedPro.usuario.apellido}
            fotoPerfil={selectedPro.usuario.fotoPerfil}
            bio={selectedPro.descripcion ?? selectedPro.descripcion_perfil}
            aniosExperiencia={
              selectedPro.experiencia != null
                ? String(selectedPro.experiencia)
                : selectedPro.aniosExperiencia != null
                  ? String(selectedPro.aniosExperiencia)
                  : undefined
            }
            horarios={selectedPro.horarios}
            zonasCobertura={selectedPro.usuario.ubicacion?.direccion}
            oficiosNombres={selectedPro.profesiones.map((p) => p.nombre)}
            calificacion={selectedPro.usuario.calificacionPromedio}
          />
        </React.Suspense>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingTop: 32,
    alignItems: "center",
    paddingBottom: 60,
  },
  sectionWrapper: {
    width: "100%",
    marginTop: 22,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    marginTop: 2,
  },
  verTodosBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  verTodosText: {
    fontSize: 13,
    fontWeight: "700",
  },
  oficiosScrollContent: {
    paddingHorizontal: 4,
    gap: 10,
    paddingBottom: 4,
  },
  oficioCard: {
    width: 108,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    gap: 8,
  },
  oficioIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  oficioLabel: {
    fontWeight: "700",
    textAlign: "center",
  },
  proLoaderBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 24,
  },
  loaderText: {
    fontSize: 13,
  },
  emptyProsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  emptyProsText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  prosScrollContent: {
    paddingHorizontal: 4,
    gap: 12,
    paddingBottom: 6,
  },
  proCard: {
    width: 196,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: { elevation: 3 },
    }),
  },
  proCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  proAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  proRatingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  proRatingText: {
    fontSize: 12,
    fontWeight: "800",
  },
  proName: {
    fontWeight: "700",
  },
  proOficio: {
    fontWeight: "600",
  },
  proBadgesRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: "700",
  },
  distanceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  distanceText: {
    fontSize: 11,
    fontWeight: "600",
  },
  roleSectionContainer: {
    width: "100%",
    marginTop: 24,
    paddingHorizontal: 4,
  },
  promoBannerCard: {
    width: "100%",
    padding: 20,
    borderRadius: 18,
    borderWidth: 1.5,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: "#FF8C00",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.16,
        shadowRadius: 8,
      },
      android: { elevation: 3 },
    }),
  },
  promoBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  promoBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  promoTitle: {
    fontWeight: "800",
    lineHeight: 24,
  },
  promoDescription: {
    lineHeight: 19,
  },
  promoCtaButton: {
    marginTop: 4,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  promoCtaText: {
    fontSize: 14,
    fontWeight: "800",
  },
  proDashboardCard: {
    width: "100%",
    padding: 18,
    borderRadius: 18,
    borderWidth: 1.5,
    gap: 12,
  },
  proDashboardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 2,
  },
  roleIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  roleCardTitle: {
    fontWeight: "800",
  },
  roleCardSubtitle: {
    marginTop: 2,
    lineHeight: 18,
  },
  proServicesFullButton: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  proPrimaryActionText: {
    fontSize: 14,
    fontWeight: "800",
  },
  proSolicitudesButton: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.2,
  },
  solicitudesLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  solicitudesLabel: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  liveCounterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  liveCounterText: {
    fontSize: 13,
    fontWeight: "800",
  },
});
