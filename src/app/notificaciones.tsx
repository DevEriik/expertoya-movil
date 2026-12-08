import { SettingsHeader } from "@/components/SettingsHeader";
import { SkeletonNotificationList } from "@/components/skeletons/ScreenSkeletons";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { useFocusEffect, useRouter } from "@/navigation/routerCompat";
import { apiClient } from "@/utils/api";
import { peekCachedJson } from "@/utils/apiCache";
import { clearBadge, syncBadgeCount } from "@/utils/badge";
import { resolverRutaNotificacion } from "@/utils/notificationRouting";
import { setCachedUnreadCount } from "@/utils/notificationsBadgeCache";
import React, {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  Platform,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type IconName = ComponentProps<typeof Ionicons>["name"];
type FilterKey = "TODAS" | "NO_LEIDAS" | "MENSAJES" | "SOLICITUDES" | "PAGOS";

interface NotificacionItem {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string;
  data: { ruta?: string; solicitudId?: string } | null;
  leida: boolean;
  critica: boolean;
  createdAt: string;
}

interface NotificacionSection {
  title: string;
  data: NotificacionItem[];
}

const ICONOS: Record<string, IconName> = {
  MENSAJE_CHAT: "chatbubble-ellipses-outline",
  NUEVA_SOLICITUD: "document-text-outline",
  PROPUESTA_VISITA: "calendar-outline",
  ESTADO_PAGO: "card-outline",
  LLAMADA_ENTRANTE: "call-outline",
};

function getVisualStyle(
  tipo: string,
  critica: boolean,
  isDark: boolean,
): { bg: string; color: string } {
  if (critica) {
    return {
      bg: isDark ? "#3D181A" : "#FCE8E6",
      color: isDark ? "#FF6B6B" : "#D93025",
    };
  }
  switch (tipo) {
    case "ESTADO_PAGO":
      return {
        bg: isDark ? "#003311" : "#E6F4EA",
        color: isDark ? "#4CAF50" : "#1E8E3E",
      };
    case "NUEVA_SOLICITUD":
    case "PROPUESTA_VISITA":
      return {
        bg: isDark ? "#4D3300" : "#FEF3E0",
        color: isDark ? "#FFB74D" : "#F29900",
      };
    case "LLAMADA_ENTRANTE":
      return {
        bg: isDark ? "#2D1B4E" : "#F3E8FD",
        color: isDark ? "#C084FC" : "#7E22CE",
      };
    default:
      return {
        bg: isDark ? "#003366" : "#E8F0FE",
        color: isDark ? "#66B2FF" : "#1A73E8",
      };
  }
}

function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";

  const minutos = Math.floor((Date.now() - fecha.getTime()) / 60000);
  if (minutos < 1) return "Ahora";
  if (minutos < 60) return `Hace ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `Hace ${horas} h`;

  return fecha.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
  });
}

function obtenerGrupoFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "Anteriores";

  const hoy = new Date();
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const inicioAyer = new Date(inicioHoy.getTime() - 24 * 60 * 60 * 1000);
  const inicioSemana = new Date(inicioHoy.getTime() - 7 * 24 * 60 * 60 * 1000);

  if (fecha >= inicioHoy) return "Hoy";
  if (fecha >= inicioAyer) return "Ayer";
  if (fecha >= inicioSemana) return "Esta semana";
  return "Anteriores";
}

function coincideFiltro(item: NotificacionItem, filtro: FilterKey): boolean {
  switch (filtro) {
    case "NO_LEIDAS":
      return !item.leida;
    case "MENSAJES":
      return item.tipo === "MENSAJE_CHAT";
    case "SOLICITUDES":
      return (
        item.tipo === "NUEVA_SOLICITUD" || item.tipo === "PROPUESTA_VISITA"
      );
    case "PAGOS":
      return (
        item.tipo === "ESTADO_PAGO" ||
        item.tipo === "LLAMADA_ENTRANTE" ||
        item.critica
      );
    default:
      return true;
  }
}

interface NotificacionRowProps {
  item: NotificacionItem;
  colors: ReturnType<typeof useTheme>;
  isDark: boolean;
  onOpen: (item: NotificacionItem) => void;
}

const NotificacionRow = React.memo(function NotificacionRow({
  item,
  colors,
  isDark,
  onOpen,
}: NotificacionRowProps) {
  const visual = getVisualStyle(item.tipo, item.critica, isDark);

  return (
    <TouchableOpacity
      onPress={() => onOpen(item)}
      activeOpacity={0.7}
      style={[
        styles.item,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: item.leida
            ? "transparent"
            : isDark
              ? "rgba(255, 138, 0, 0.45)"
              : "rgba(255, 138, 0, 0.35)",
        },
      ]}
    >
      <View style={[styles.iconContainer, { backgroundColor: visual.bg }]}>
        <Ionicons
          name={ICONOS[item.tipo] ?? "notifications-outline"}
          size={22}
          color={visual.color}
        />
      </View>

      <View style={styles.itemText}>
        <View style={styles.itemTitleRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.itemTitle,
              {
                color: colors.text,
                fontWeight: item.leida ? "600" : "800",
              },
            ]}
          >
            {item.titulo}
          </Text>
          <Text style={[styles.itemDate, { color: colors.textSecondary }]}>
            {formatearFecha(item.createdAt)}
          </Text>
          {!item.leida && (
            <View
              style={[styles.unreadDot, { backgroundColor: colors.primary }]}
            />
          )}
        </View>

        <Text
          numberOfLines={2}
          style={[styles.itemBody, { color: colors.textSecondary }]}
        >
          {item.cuerpo}
        </Text>
      </View>

      {item.critica && (
        <Ionicons
          name="alert-circle"
          size={18}
          color="#EF4444"
          style={{ marginLeft: 8 }}
        />
      )}
    </TouchableOpacity>
  );
});

export default function NotificacionesScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { isDarkMode: isDark, highContrast } = useAccessibility();

  const cachedNotificaciones = peekCachedJson<{
    data?: NotificacionItem[];
    noLeidas?: number;
  }>("/api/notificaciones?limit=50");
  const [items, setItems] = useState<NotificacionItem[]>(
    () => cachedNotificaciones?.data ?? [],
  );
  const itemsRef = useRef<NotificacionItem[]>([]);
  itemsRef.current = items;
  const [noLeidas, setNoLeidas] = useState(
    () => Number(cachedNotificaciones?.noLeidas) || 0,
  );
  const [filtro, setFiltro] = useState<FilterKey>("TODAS");
  const [cargando, setCargando] = useState(
    () => cachedNotificaciones === null,
  );
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async (modo: "inicial" | "refresh") => {
    if (modo === "refresh" || itemsRef.current.length > 0) {
      setRefrescando(true);
    } else {
      setCargando(true);
    }

    setError(null);

    try {
      const res = await apiClient("/api/notificaciones?limit=50");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      const noLeidasActuales = Number(data?.noLeidas) || 0;
      setItems(Array.isArray(data?.data) ? data.data : []);
      setNoLeidas(noLeidasActuales);
      // La bandeja es la fuente del contador; el badge puede reutilizarlo.
      setCachedUnreadCount(noLeidasActuales);
    } catch (e) {
      console.warn("No se pudieron cargar las notificaciones:", e);
      setError("No se pudieron cargar las notificaciones.");
    } finally {
      setCargando(false);
      setRefrescando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar("inicial");
    }, [cargar]),
  );

  const marcarTodas = useCallback(async () => {
    if (noLeidas === 0) return;

    try {
      const res = await apiClient("/api/notificaciones/leer-todas", {
        method: "PATCH",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      setItems((prev) => prev.map((n) => ({ ...n, leida: true })));
      setNoLeidas(0);
      setCachedUnreadCount(0);
      await clearBadge();
    } catch (e) {
      console.warn("No se pudieron marcar como leídas:", e);
    }
  }, [noLeidas]);

  const abrir = useCallback(
    async (item: NotificacionItem) => {
      if (!item.leida) {
        setItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, leida: true } : n)),
        );
        setNoLeidas((prev) => {
          const next = Math.max(prev - 1, 0);
          setCachedUnreadCount(next);
          return next;
        });

        apiClient(`/api/notificaciones/${item.id}/leer`, {
          method: "PATCH",
        })
          .then(() => syncBadgeCount())
          .catch((e) => {
            console.warn("No se pudo marcar la notificación como leída:", e);
          });
      }

      router.push(resolverRutaNotificacion(item.data));
    },
    [router],
  );

  const sections = useMemo<NotificacionSection[]>(() => {
    const filtrados = items.filter((item) => coincideFiltro(item, filtro));
    const grupos = new Map<string, NotificacionItem[]>();
    const orden = ["Hoy", "Ayer", "Esta semana", "Anteriores"];

    for (const item of filtrados) {
      const grupo = obtenerGrupoFecha(item.createdAt);
      const lista = grupos.get(grupo) || [];
      lista.push(item);
      grupos.set(grupo, lista);
    }

    return orden
      .filter((key) => (grupos.get(key)?.length ?? 0) > 0)
      .map((key) => ({
        title: key,
        data: grupos.get(key)!,
      }));
  }, [items, filtro]);

  const filters: { key: FilterKey; label: string; count?: number }[] = [
    { key: "TODAS", label: "Todas", count: items.length },
    { key: "NO_LEIDAS", label: "Sin leer", count: noLeidas },
    { key: "MENSAJES", label: "Mensajes" },
    { key: "SOLICITUDES", label: "Solicitudes" },
    { key: "PAGOS", label: "Pagos y alertas" },
  ];

  const renderItem = useCallback(
    ({ item }: { item: NotificacionItem }) => (
      <NotificacionRow
        item={item}
        colors={colors}
        isDark={isDark}
        onOpen={abrir}
      />
    ),
    [abrir, colors, isDark],
  );

  const keyExtractor = useCallback(
    (item: NotificacionItem) => item.id,
    [],
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: NotificacionSection }) => (
      <View style={styles.sectionHeader}>
        <Text
          style={[styles.sectionHeaderTitle, { color: colors.textSecondary }]}
        >
          {section.title.toUpperCase()}
        </Text>
        <Text
          style={[styles.sectionHeaderCount, { color: colors.textSecondary }]}
        >
          {section.data.length}
        </Text>
      </View>
    ),
    [colors],
  );

  const handleRefresh = useCallback(() => {
    cargar("refresh");
  }, [cargar]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SettingsHeader title="Bandeja de Notificaciones" />

      {/* Barra de resumen y filtros */}
      <View
        style={[
          styles.toolbar,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
            {noLeidas > 0
              ? `${noLeidas} ${noLeidas === 1 ? "notificación sin leer" : "notificaciones sin leer"}`
              : "Estás al día"}
          </Text>

          <TouchableOpacity
            onPress={marcarTodas}
            disabled={noLeidas === 0}
            style={[
              styles.markAllPill,
              {
                backgroundColor:
                  noLeidas === 0
                    ? colors.backgroundSelected
                    : isDark
                      ? "rgba(255, 138, 0, 0.2)"
                      : "#FFF3E0",
              },
            ]}
          >
            <Ionicons
              name="checkmark-done-outline"
              size={15}
              color={noLeidas === 0 ? colors.textSecondary : colors.primary}
            />
            <Text
              style={[
                styles.markAllText,
                {
                  color:
                    noLeidas === 0 ? colors.textSecondary : colors.primary,
                },
              ]}
            >
              Marcar leídas
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsRow}
        >
          {filters.map((f) => {
            const active = filtro === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFiltro(f.key)}
                activeOpacity={0.75}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? colors.primary
                      : colors.background,
                    borderColor: active
                      ? colors.primary
                      : colors.backgroundSelected,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? "#FFFFFF" : colors.textSecondary },
                  ]}
                >
                  {f.label}
                  {typeof f.count === "number" && f.count > 0
                    ? ` (${f.count})`
                    : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {cargando && items.length === 0 ? (
        <SkeletonNotificationList
          colors={colors}
          isDark={isDark}
          highContrast={highContrast}
          rows={4}
          style={styles.skeletonContent}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={keyExtractor}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={
            sections.length === 0 ? styles.emptyContainer : styles.listContent
          }
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          refreshControl={
            <RefreshControl
              refreshing={refrescando}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderSectionHeader={renderSectionHeader}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons
                name="notifications-off-outline"
                size={48}
                color={colors.textSecondary}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {error
                  ? error
                  : filtro === "TODAS"
                    ? "No tenés notificaciones"
                    : "No hay notificaciones en esta categoría"}
              </Text>
              {error ? (
                <TouchableOpacity
                  onPress={() => cargar("inicial")}
                  style={[
                    styles.retryButton,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={styles.retryText}>Reintentar</Text>
                </TouchableOpacity>
              ) : (
                filtro !== "TODAS" && (
                  <TouchableOpacity
                    onPress={() => setFiltro("TODAS")}
                    style={[
                      styles.retryButton,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text style={styles.retryText}>Ver todas</Text>
                  </TouchableOpacity>
                )
              )}
            </View>
          }
          renderItem={renderItem}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  toolbar: {
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.05)",
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: "600",
  },
  markAllPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  markAllText: { fontSize: 12, fontWeight: "700" },
  filterChipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  skeletonContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  listContent: { paddingHorizontal: 16, paddingBottom: 40, paddingTop: 8 },
  emptyContainer: { flexGrow: 1 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionHeaderTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  sectionHeaderCount: {
    fontSize: 12,
    fontWeight: "700",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 12,
    textAlign: "center",
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  itemText: { flex: 1 },
  itemTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  itemTitle: { flex: 1, fontSize: 14 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  itemBody: { fontSize: 13, marginTop: 3, lineHeight: 18 },
  itemDate: { fontSize: 11, fontWeight: "600" },
});
