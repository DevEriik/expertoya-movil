import { ProfessionalsMap } from "@/components/search/ProfessionalsMap";
import UserAvatar from "@/components/UserAvatar";
import {
  haversineKm,
  resolveProfessionalCoords,
} from "@/components/search/mapUtils";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useLocation } from "@/hooks/useLocation";
import { ServicioPublicadoItem } from "@/types/service";
import { apiClient } from "@/utils/api";
import { Coords, COVERAGE_MESSAGE, isInCoverageZone } from "@/utils/geoZone";
import { getPublicServicesByProfessionalId } from "@/utils/servicesStorage";
import { Ionicons } from '@/components/ui/VectorIcons';
import { useLocalSearchParams, useIsFocused, useRouter } from '@/navigation/routerCompat';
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
  FlatList,
  InteractionManager,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Profesion {
  _id: string;
  nombre: string;
  descripcion?: string;
}

interface Profesional {
  _id: string;
  usuario: {
    _id: string;
    nombre: string;
    apellido: string;
    fotoPerfil?: string;
    calificacionPromedio?: number;
    ubicacion?: { direccion?: string };
  };
  profesiones: Profesion[];
  descripcion?: string;
  descripcion_perfil?: string;
  experiencia?: number | null;
  aniosExperiencia?: number | null;
  horarios?: {
    id?: string;
    dia_semana: number;
    hora_inicio: string;
    hora_fin: string;
  }[];
  tarifaBase?: number;
  distanciaKm?: number;
  lat?: number;
  lng?: number;
  latitud?: number;
  longitud?: number;
}

const RADIOS_KM = [5, 10, 20, 30] as const;
const RADIO_POR_DEFECTO = 20;

// Modales pesados fuera del arranque de la tab de búsqueda.
const ProfilePreviewModal = React.lazy(
  () => import("@/components/ProfilePreviewModal"),
);
const ContactModal = React.lazy(() =>
  import("@/components/chat/ContactModal").then((m) => ({
    default: m.ContactModal,
  })),
);
const SolicitudModal = React.lazy(() =>
  import("@/components/solicitudes/solicitudModal").then((m) => ({
    default: m.SolicitudModal,
  })),
);

interface SearchCriteria {
  nombre: string;
  profesion: string;
  precioMin: string;
  precioMax: string;
  sortByPriceAsc: boolean;
  direccion: string;
  useGPS: boolean;
  coords: Coords | null;
}

const normalizeText = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const CITY_CENTER_FALLBACKS: { pattern: RegExp; coords: Coords }[] = [
  { pattern: /neuquen/, coords: { lat: -38.9516, lng: -68.0591 } },
  { pattern: /plottier/, coords: { lat: -38.9667, lng: -68.2333 } },
  { pattern: /cipolletti/, coords: { lat: -38.9339, lng: -67.9903 } },
  { pattern: /centenario/, coords: { lat: -38.8294, lng: -68.1319 } },
];

const geocodeManualAddress = async (raw: string): Promise<Coords | null> => {
  const cleaned = raw.trim();
  if (cleaned.length < 3) return null;

  const norm = normalizeText(cleaned);
  const hasRegionHint =
    /neuquen|plottier|cipolletti|centenario|rio negro|argentina/.test(norm);
  const queries = hasRegionHint
    ? [`${cleaned}, Argentina`]
    : [`${cleaned}, Neuquén, Argentina`, `${cleaned}, Argentina`];

  for (const q of queries) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "ExpertoYa-Mobile/1.0",
          },
        },
      );
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          const lat = Number(list[0].lat);
          const lng = Number(list[0].lon);
          if (!isNaN(lat) && !isNaN(lng)) {
            return { lat, lng };
          }
        }
      }
    } catch {
      // Continuar al siguiente intento o fallback
    }
  }

  const cityFallback = CITY_CENTER_FALLBACKS.find((c) => c.pattern.test(norm));
  return cityFallback ? cityFallback.coords : null;
};

const buildSearchParams = (
  criteria: SearchCriteria,
  includeCoords: boolean,
): string => {
  const params = new URLSearchParams();
  if (criteria.nombre.trim()) params.append("nombre", criteria.nombre.trim());
  if (includeCoords && criteria.coords) {
    params.append("lat", String(criteria.coords.lat));
    params.append("lng", String(criteria.coords.lng));
  }
  if (!criteria.useGPS && !includeCoords && criteria.direccion.trim()) {
    params.append("direccion", criteria.direccion.trim());
  }
  if (criteria.profesion) params.append("profesion", criteria.profesion);
  if (criteria.precioMin.trim()) {
    params.append("precioMin", criteria.precioMin.trim());
  }
  if (criteria.precioMax.trim()) {
    params.append("precioMax", criteria.precioMax.trim());
  }
  if (criteria.sortByPriceAsc) params.append("sort", "precio_asc");
  return params.toString();
};

const fetchProfessionalsWithFallback = async (criteria: SearchCriteria) => {
  const includeCoords = Boolean(criteria.coords);
  const queryWithCoords = buildSearchParams(criteria, includeCoords);
  const response = await apiClient(
    `/api/profesionales/buscar${queryWithCoords ? `?${queryWithCoords}` : ""}`,
  );
  if (!response.ok) {
    return { items: [] as Profesional[], fueraDeCobertura: false };
  }

  const data = await response.json();
  let result: Profesional[] = Array.isArray(data?.data ?? data)
    ? (data?.data ?? data)
    : [];
  const fueraDeCobertura = Boolean(data?.fueraDeCobertura);

  // Fallback: if coords were sent and backend returned 0 (e.g. professionals
  // in DB without saved latitud/longitud), retry without lat/lng so they still appear.
  if (criteria.coords && !fueraDeCobertura && result.length === 0) {
    const fallbackQuery = buildSearchParams(criteria, false);
    const fallbackRes = await apiClient(
      `/api/profesionales/buscar${fallbackQuery ? `?${fallbackQuery}` : ""}`,
    );
    if (fallbackRes.ok) {
      const fallbackData = await fallbackRes.json();
      const fallbackResult = fallbackData?.data ?? fallbackData;
      if (Array.isArray(fallbackResult)) {
        result = fallbackResult;
      }
    }
  }

  return { items: result, fueraDeCobertura };
};

const profesionalKeyExtractor = (item: Profesional) => item._id;

export default function BusquedaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { oficio: oficioParam } = useLocalSearchParams<{ oficio?: string }>();
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();
  const { usuario } = useAuth();
  const {
    coords,
    permission,
    loading: locationLoading,
    getCurrentLocation,
  } = useLocation();
  const initialFetchDone = useRef(false);
  const searchRequestIdRef = useRef(0);
  const autoSearchRef = useRef<string | null>(null);
  const servicesRequestIdRef = useRef(0);

  const [useGPS, setUseGPS] = useState(true);
  const [manualAddress, setManualAddress] = useState("");
  const [manualCoords, setManualCoords] = useState<Coords | null>(null);
  const [outOfZone, setOutOfZone] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [profesiones, setProfesiones] = useState<Profesion[]>([]);
  const [profesionesLoaded, setProfesionesLoaded] = useState(false);
  const [selectedProfesion, setSelectedProfesion] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [precioMin, setPrecioMin] = useState("");
  const [precioMax, setPrecioMax] = useState("");
  const [sortByPriceAsc, setSortByPriceAsc] = useState(false);
  const [radioKm, setRadioKm] = useState<number>(RADIO_POR_DEFECTO);
  const [isSolicitudModalVisible, setIsSolicitudModalVisible] = useState(false);

  const [selectedPro, setSelectedPro] = useState<Profesional | null>(null);
  const [selectedProServices, setSelectedProServices] = useState<
    ServicioPublicadoItem[]
  >([]);
  const [showProModal, setShowProModal] = useState(false);

  const [contactPro, setContactPro] = useState<Profesional | null>(null);

  const handleSelectProfesional = useCallback((pro: Profesional) => {
    // Abrimos el detalle sin esperar servicios; el modal los carga por su cuenta.
    servicesRequestIdRef.current += 1;
    setSelectedPro(pro);
    setSelectedProServices([]);
    setShowProModal(true);
  }, []);

  const handleContact = useCallback((pro: Profesional) => {
    setContactPro(pro);
  }, []);

  const handleRequest = useCallback((pro: Profesional) => {
    setSelectedPro(pro);
    setSelectedProServices([]);
    setIsSolicitudModalVisible(true);

    const requestId = ++servicesRequestIdRef.current;
    void getPublicServicesByProfessionalId(pro._id)
      .then((srvs) => {
        if (requestId === servicesRequestIdRef.current) {
          setSelectedProServices(srvs);
        }
      })
      .catch(() => {});
  }, []);

  const activeCoords = useGPS ? coords : manualCoords;

  useEffect(() => {
    if (activeCoords) {
      const inside = isInCoverageZone({
        lat: activeCoords.lat,
        lng: activeCoords.lng,
      });
      setOutOfZone(!inside);
    } else {
      setOutOfZone(false);
    }
  }, [activeCoords]);

  const currentCriteria = useCallback(
    (): SearchCriteria => ({
      nombre: searchTerm,
      profesion: selectedProfesion,
      precioMin,
      precioMax,
      sortByPriceAsc,
      direccion: manualAddress,
      useGPS,
      coords: useGPS ? coords : manualCoords,
    }),
    [
      searchTerm,
      selectedProfesion,
      precioMin,
      precioMax,
      sortByPriceAsc,
      manualAddress,
      useGPS,
      coords,
      manualCoords,
    ],
  );

  const runSearch = useCallback(
    async (
      criteria: SearchCriteria,
      options: { coords?: Coords | null; requestLocation?: boolean } = {},
    ) => {
      const requestId = ++searchRequestIdRef.current;
      let searchCoords =
        options.coords !== undefined ? options.coords : criteria.coords;
      const activeUseGPS = criteria.useGPS;

      if (
        activeUseGPS &&
        !searchCoords &&
        options.requestLocation !== false
      ) {
        setLoading(true);
        searchCoords = await getCurrentLocation();
        if (requestId !== searchRequestIdRef.current) return;
        if (!searchCoords) {
          setLoading(false);
          setUseGPS(false);
          Alert.alert(
            "Ubicación necesaria",
            "No pudimos obtener tu ubicación. Activá el GPS o usá dirección manual.",
          );
          return;
        }
      }

      // Otra búsqueda más nueva ya tomó el control mientras se resolvía la
      // ubicación: esta respuesta debe descartarse.
      if (requestId !== searchRequestIdRef.current) return;

      if (!activeUseGPS && criteria.direccion.trim() && !searchCoords) {
        setLoading(true);
        const geocoded = await geocodeManualAddress(criteria.direccion);
        if (requestId !== searchRequestIdRef.current) return;
        if (geocoded) {
          searchCoords = geocoded;
          setManualCoords(geocoded);
        }
      }

      setLoading(true);
      try {
        const { items, fueraDeCobertura } =
          await fetchProfessionalsWithFallback({
            ...criteria,
            coords: searchCoords,
            useGPS: activeUseGPS,
          });
        if (requestId !== searchRequestIdRef.current) return;
        setProfesionales(items);
        setOutOfZone(fueraDeCobertura);
      } catch (error) {
        if (requestId !== searchRequestIdRef.current) return;
        console.error("Error al buscar profesionales:", error);
        Alert.alert("Error", "No se pudieron cargar los profesionales");
        setProfesionales([]);
      } finally {
        if (requestId === searchRequestIdRef.current) {
          setLoading(false);
          setHasSearched(true);
        }
      }
    },
    [getCurrentLocation],
  );

  const buscarProfesionales = useCallback(
    (overrides?: Partial<SearchCriteria>) =>
      runSearch(
        { ...currentCriteria(), ...overrides },
        { requestLocation: false },
      ),
    [currentCriteria, runSearch],
  );

  const handleUseGPS = useCallback(async () => {
    setUseGPS(true);
    // Acción explícita del usuario: recién acá se puede abrir el diálogo de
    // permiso del sistema y forzamos un fix actual.
    const current = await getCurrentLocation({ forceRefresh: true });
    if (!current) {
      setUseGPS(false);
      return;
    }
    void runSearch(
      { ...currentCriteria(), useGPS: true, coords: current },
      { coords: current },
    );
  }, [currentCriteria, getCurrentLocation, runSearch]);

  const handleUseManualAddress = useCallback(() => {
    setUseGPS(false);
    setOutOfZone(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchProfesiones = async () => {
      try {
        const response = await apiClient("/api/profesiones");
        if (response.ok) {
          const data = await response.json();
          const result = data?.data ?? data;
          if (!cancelled) {
            setProfesiones(Array.isArray(result) ? result : []);
          }
        }
      } catch (error) {
        console.error("Error al cargar profesiones:", error);
        if (!cancelled) setProfesiones([]);
      } finally {
        // Marcamos el catálogo como resuelto incluso si falló para no bloquear
        // la búsqueda automática por oficio.
        if (!cancelled) setProfesionesLoaded(true);
      }
    };
    void fetchProfesiones();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!oficioParam) {
      autoSearchRef.current = null;
      return;
    }
    // Esperamos el catálogo para enviar el ID de profesión desde la primera
    // búsqueda y evitar el doble request al entrar desde Home.
    if (!profesionesLoaded || autoSearchRef.current === oficioParam) return;

    autoSearchRef.current = oficioParam;
    const normTarget = normalizeText(oficioParam);
    const match =
      profesiones.find((p) => normalizeText(p.nombre) === normTarget) ||
      profesiones.find(
        (p) =>
          normalizeText(p.nombre).includes(normTarget) ||
          normTarget.includes(normalizeText(p.nombre)),
      );
    const profesionFilterValue = match?._id || oficioParam;
    setSearchTerm("");
    setSelectedProfesion(match?._id ?? "");
    void runSearch(
      { ...currentCriteria(), nombre: "", profesion: profesionFilterValue },
      { requestLocation: false },
    );
  }, [oficioParam, profesionesLoaded, profesiones, currentCriteria, runSearch]);

  useEffect(() => {
    if (oficioParam || initialFetchDone.current) return;
    initialFetchDone.current = true;
    void runSearch(currentCriteria(), { requestLocation: false });
  }, [oficioParam, currentCriteria, runSearch]);

  // Comparte/conserva el fix global. Si está vencido, el provider devuelve el
  // último valor y refresca en segundo plano sin abrir ningún permiso.
  useEffect(() => {
    if (!isFocused) return;

    const task = InteractionManager.runAfterInteractions(() => {
      void getCurrentLocation({ requestPermission: false });
    });

    return () => task.cancel();
  }, [getCurrentLocation, isFocused]);

  const profesionalesVisibles = useMemo(() => {
    if (!activeCoords) return profesionales;

    return profesionales
      .map((p) => {
        if (typeof p.distanciaKm === "number") return p;
        const resolved = resolveProfessionalCoords(p, activeCoords);
        return {
          ...p,
          distanciaKm: Number(haversineKm(activeCoords, resolved).toFixed(2)),
        };
      })
      .filter((p) => (p.distanciaKm ?? Infinity) <= radioKm);
  }, [profesionales, radioKm, activeCoords]);

  const siguienteRadio = RADIOS_KM.find((r) => r > radioKm);
  const sinResultadosEnRadio =
    profesionales.length > 0 && profesionalesVisibles.length === 0;

  const handleSearch = useCallback(() => {
    void buscarProfesionales();
  }, [buscarProfesionales]);

  const handleToggleFilters = useCallback(() => {
    setShowFilters((prev) => !prev);
  }, []);

  const handleToggleSort = useCallback(() => {
    setSortByPriceAsc((prev) => !prev);
  }, []);

  const handleApplyFilters = useCallback(() => {
    setShowFilters(false);
    void buscarProfesionales();
  }, [buscarProfesionales]);

  const renderProfesional = useCallback(
    ({ item }: { item: Profesional }) => (
      <ProfessionalCard
        professional={item}
        colors={colors}
        currentUserId={usuario?.id}
        onSelect={handleSelectProfesional}
        onContact={handleContact}
        onRequest={handleRequest}
      />
    ),
    [
      colors,
      usuario?.id,
      handleSelectProfesional,
      handleContact,
      handleRequest,
    ],
  );

  const listHeader = useMemo(
    () => (
      <View style={styles.headerSection}>
              <View style={styles.titleHeader}>
                <Text
                  style={[
                    styles.title,
                    { color: isDark ? "#FFFFFF" : "#1A237E" },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Profesionales
                </Text>
              </View>

              <ProfessionalsMap
                profesionales={profesionalesVisibles}
                userCoords={activeCoords}
                radioKm={activeCoords ? radioKm : 0}
                onSelectProfesional={(pro) =>
                  handleSelectProfesional(pro as Profesional)
                }
              />

              <View
                style={[
                  styles.locationCard,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: colors.backgroundSelected,
                  },
                ]}
              >
                <View style={styles.locationHeader}>
                  <Ionicons
                    name="location-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={[styles.locationTitle, { color: colors.text }]}>
                    Ubicación para búsqueda
                  </Text>
                </View>

                <View style={styles.locationButtons}>
                  <TouchableOpacity
                    style={[
                      styles.locationButton,
                      {
                        backgroundColor: useGPS
                          ? colors.primary
                          : colors.background,
                        borderColor: colors.backgroundSelected,
                      },
                    ]}
                    onPress={handleUseGPS}
                    disabled={locationLoading}
                  >
                    <Ionicons
                      name="navigate-outline"
                      size={16}
                      color={useGPS ? "#FFFFFF" : colors.text}
                    />
                    <Text
                      style={[
                        styles.locationButtonText,
                        { color: useGPS ? "#FFFFFF" : colors.text },
                      ]}
                    >
                      Usar GPS
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.locationButton,
                      {
                        backgroundColor: !useGPS
                          ? colors.primary
                          : colors.background,
                        borderColor: colors.backgroundSelected,
                      },
                    ]}
                    onPress={handleUseManualAddress}
                  >
                    <Ionicons
                      name="create-outline"
                      size={16}
                      color={!useGPS ? "#FFFFFF" : colors.text}
                    />
                    <Text
                      style={[
                        styles.locationButtonText,
                        { color: !useGPS ? "#FFFFFF" : colors.text },
                      ]}
                    >
                      Dirección manual
                    </Text>
                  </TouchableOpacity>
                </View>

                {useGPS && (
                  <View style={styles.locationStatus}>
                    {locationLoading ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : coords ? (
                      <Text
                        style={[
                          styles.locationStatusText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Ubicación actual: {coords.lat.toFixed(4)},{" "}
                        {coords.lng.toFixed(4)}
                      </Text>
                    ) : permission === "denied" ? (
                      <Text
                        style={[
                          styles.locationStatusText,
                          { color: colors.warning },
                        ]}
                      >
                        Permiso de ubicación denegado. Podés usar dirección
                        manual.
                      </Text>
                    ) : (
                      <Text
                        style={[
                          styles.locationStatusText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Presioná "Usar GPS" para obtener tu ubicación actual
                      </Text>
                    )}
                  </View>
                )}

                {activeCoords && (
                  <View style={styles.radiusSection}>
                    <Text style={[styles.filterLabel, { color: colors.text }]}>
                      Distancia máxima
                    </Text>
                    <View style={styles.chipsRow}>
                      {RADIOS_KM.map((km) => {
                        const activo = km === radioKm;
                        return (
                          <TouchableOpacity
                            key={km}
                            onPress={() => setRadioKm(km)}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: activo }}
                            accessibilityLabel={`Radio de ${km} kilómetros`}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: activo
                                  ? colors.primary
                                  : colors.background,
                                borderColor: colors.backgroundSelected,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                {
                                  color: activo ? "#FFFFFF" : colors.text,
                                },
                              ]}
                            >
                              {km} km
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {!useGPS && (
                  <TextInput
                    style={[
                      styles.manualInput,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.backgroundSelected,
                        color: colors.text,
                      },
                    ]}
                    placeholder="Ingresá tu dirección (ej: Av. Argentina 450, Neuquén)"
                    placeholderTextColor={colors.textSecondary}
                    value={manualAddress}
                    onChangeText={(text) => {
                      setManualAddress(text);
                      if (manualCoords) setManualCoords(null);
                    }}
                    onSubmitEditing={handleSearch}
                    returnKeyType="search"
                  />
                )}
                {!useGPS && (
                  <Text
                    style={[
                      styles.locationStatusText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {manualCoords
                      ? `Dirección ubicada: ${manualCoords.lat.toFixed(4)}, ${manualCoords.lng.toFixed(4)}`
                      : "Ingresá calle y altura o ciudad y presioná Buscar."}
                  </Text>
                )}

                {outOfZone && (
                  <View
                    style={[
                      styles.warningBanner,
                      {
                        backgroundColor: colors.warningBg,
                        borderColor: colors.warning,
                      },
                    ]}
                  >
                    <Ionicons
                      name="warning-outline"
                      size={18}
                      color={colors.warning}
                    />
                    <Text
                      style={[styles.warningText, { color: colors.warning }]}
                    >
                      {COVERAGE_MESSAGE}
                    </Text>
                  </View>
                )}
              </View>

              <View
                style={[
                  styles.searchRow,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: colors.backgroundSelected,
                  },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={20}
                  color={colors.textSecondary}
                />
                <TextInput
                  style={[styles.searchInput, { color: colors.text }]}
                  placeholder="Buscar por nombre u oficio..."
                  placeholderTextColor={colors.textSecondary}
                  value={searchTerm}
                  onChangeText={setSearchTerm}
                  onSubmitEditing={handleSearch}
                  returnKeyType="search"
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.searchButton,
                  { backgroundColor: colors.primary },
                ]}
                onPress={handleSearch}
              >
                <Text style={styles.searchButtonText}>Buscar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.filterToggle,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: colors.backgroundSelected,
                  },
                ]}
                onPress={handleToggleFilters}
              >
                <Ionicons
                  name="options-outline"
                  size={20}
                  color={colors.primary}
                />
                <Text
                  style={[styles.filterToggleText, { color: colors.primary }]}
                >
                  Filtros
                  {(selectedProfesion ||
                    precioMin ||
                    precioMax ||
                    sortByPriceAsc) &&
                    " •"}
                </Text>
                <Ionicons
                  name={
                    showFilters ? "chevron-up-outline" : "chevron-down-outline"
                  }
                  size={18}
                  color={colors.primary}
                />
              </TouchableOpacity>

              {showFilters && (
                <View
                  style={[
                    styles.filtersPanel,
                    {
                      backgroundColor: colors.backgroundElement,
                      borderColor: colors.backgroundSelected,
                    },
                  ]}
                >
                  <Text style={[styles.filterLabel, { color: colors.text }]}>
                    Oficio
                  </Text>
                  <View style={styles.chipsRow}>
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            selectedProfesion === ""
                              ? colors.primary
                              : colors.background,
                          borderColor: colors.backgroundSelected,
                        },
                      ]}
                      onPress={() => setSelectedProfesion("")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color:
                              selectedProfesion === ""
                                ? "#FFFFFF"
                                : colors.text,
                          },
                        ]}
                      >
                        Todos
                      </Text>
                    </TouchableOpacity>
                    {profesiones.map((profesion) => (
                      <TouchableOpacity
                        key={profesion._id}
                        style={[
                          styles.chip,
                          {
                            backgroundColor:
                              selectedProfesion === profesion._id
                                ? colors.primary
                                : colors.background,
                            borderColor: colors.backgroundSelected,
                          },
                        ]}
                        onPress={() => setSelectedProfesion(profesion._id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color:
                                selectedProfesion === profesion._id
                                  ? "#FFFFFF"
                                  : colors.text,
                            },
                          ]}
                        >
                          {profesion.nombre}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={[styles.filterLabel, { color: colors.text }]}>
                    Precio por hora
                  </Text>
                  <View style={styles.priceRow}>
                    <TextInput
                      style={[
                        styles.priceInput,
                        {
                          backgroundColor: colors.background,
                          borderColor: colors.backgroundSelected,
                          color: colors.text,
                        },
                      ]}
                      placeholder="Mín"
                      placeholderTextColor={colors.textSecondary}
                      value={precioMin}
                      onChangeText={setPrecioMin}
                      keyboardType="numeric"
                    />
                    <TextInput
                      style={[
                        styles.priceInput,
                        {
                          backgroundColor: colors.background,
                          borderColor: colors.backgroundSelected,
                          color: colors.text,
                        },
                      ]}
                      placeholder="Máx"
                      placeholderTextColor={colors.textSecondary}
                      value={precioMax}
                      onChangeText={setPrecioMax}
                      keyboardType="numeric"
                    />
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.sortRow,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.backgroundSelected,
                      },
                    ]}
                    onPress={handleToggleSort}
                  >
                    <Ionicons
                      name={sortByPriceAsc ? "checkbox" : "square-outline"}
                      size={22}
                      color={colors.primary}
                    />
                    <Text style={[styles.sortText, { color: colors.text }]}>
                      Ordenar por menor precio
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.applyButton,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={handleApplyFilters}
                  >
                    <Text style={styles.searchButtonText}>Aplicar filtros</Text>
                  </TouchableOpacity>
                </View>
              )}
      </View>
    ),
    [
      colors,
      isDark,
      profesionalesVisibles,
      useGPS,
      coords,
      radioKm,
      locationLoading,
      permission,
      outOfZone,
      manualAddress,
      searchTerm,
      profesiones,
      selectedProfesion,
      showFilters,
      precioMin,
      precioMax,
      sortByPriceAsc,
      handleUseGPS,
      handleUseManualAddress,
      handleSearch,
      handleToggleFilters,
      handleToggleSort,
      handleApplyFilters,
      handleSelectProfesional,
    ],
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + 20,
        },
      ]}
    >
      <FlatList
        data={profesionalesVisibles}
        renderItem={renderProfesional}
        keyExtractor={profesionalKeyExtractor}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={listHeader}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews={Platform.OS === "android"}
        ListEmptyComponent={
          loading ? (
            <ProfessionalListSkeleton colors={colors} />
          ) : hasSearched ? (
              outOfZone ? (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name="warning-outline"
                    size={48}
                    color={colors.warning}
                  />
                  <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                  >
                    Tu ubicación está fuera de la zona de cobertura.
                  </Text>
                </View>
              ) : sinResultadosEnRadio ? (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name="navigate-outline"
                    size={48}
                    color={colors.primary}
                  />
                  <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                  >
                    No hay profesionales a menos de {radioKm} km.
                  </Text>
                  {siguienteRadio ? (
                    <TouchableOpacity
                      onPress={() => setRadioKm(siguienteRadio)}
                      style={[
                        styles.emptyAction,
                        { borderColor: colors.primary },
                      ]}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.emptyActionText,
                          { color: colors.primary },
                        ]}
                      >
                        Ampliar a {siguienteRadio} km
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text
                      style={[
                        styles.emptyText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Probá quitando filtros de oficio o precio.
                    </Text>
                  )}
                </View>
              ) : (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name="search-outline"
                    size={48}
                    color={colors.textSecondary}
                  />
                  <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                  >
                    No se encontraron profesionales
                  </Text>
                </View>
              )
            ) : (
              <View style={styles.emptyContainer}>
                <Text
                  style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                  Configurá tu ubicación y presioná Buscar
                </Text>
              </View>
            )
        }
      />

      {loading && (
        <View
          pointerEvents="none"
          style={[styles.loadingOverlay, { bottom: insets.bottom + 20 }]}
        >
          <View
            style={[
              styles.loadingPill,
              {
                backgroundColor: colors.backgroundElement,
                borderColor: colors.backgroundSelected,
              },
            ]}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text
              style={[styles.loadingPillText, { color: colors.textSecondary }]}
            >
              Buscando...
            </Text>
          </View>
        </View>
      )}

      {selectedPro && (
        <React.Suspense fallback={null}>
          <ProfilePreviewModal
            visible={showProModal}
            onClose={() => setShowProModal(false)}
            profesionalId={selectedPro._id}
            onContact={
              selectedPro.usuario._id === usuario?.id ||
                selectedPro._id === usuario?.id
                ? undefined
                : () => {
                  setShowProModal(false);
                  setContactPro(selectedPro);
                }
            }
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
            servicios={selectedProServices}
          />
        </React.Suspense>
      )}

      {contactPro && (
        <React.Suspense fallback={null}>
          <ContactModal
            visible={Boolean(contactPro)}
            professionalId={contactPro._id}
            professionalName={`${contactPro.usuario.nombre} ${contactPro.usuario.apellido}`.trim()}
            professionalPhoto={contactPro.usuario.fotoPerfil}
            profession={contactPro.profesiones.map((p) => p.nombre).join(", ")}
            onClose={() => setContactPro(null)}
            onSuccess={(solicitudId) => {
              setContactPro(null);
              router.push({
                pathname: "/(tabs)/chat",
                params: { chatId: solicitudId },
              });
            }}
          />
        </React.Suspense>
      )}

      {isSolicitudModalVisible && (
        <React.Suspense fallback={null}>
          <SolicitudModal
            visible={isSolicitudModalVisible}
            onClose={() => setIsSolicitudModalVisible(false)}
            onSubmit={async (data) => {
          try {
            // 1. Validamos usando _id (que es como TypeScript conoce al profesional en el frontend)
            if (!selectedPro || !selectedPro._id) {
              Alert.alert("Error", "No hay un profesional seleccionado.");
              return;
            }

            // 2. Intentamos agarrar el ID del servicio real.
            let servicioId =
              selectedProServices.length > 0 ? selectedProServices[0].id : null;

            if (!servicioId) {
              console.warn(
                "⚠️ Profesional sin servicios. Usando ID de prueba...",
              );
              servicioId = "servicio-de-prueba-123";
            }

            // 3. Armamos el paquete usando selectedPro._id para complacer a TypeScript
            const payload = {
              profesionalId: selectedPro._id, // Usamos _id aquí porque así está tipado el frontend
              servicioId: servicioId,
              descripcion: data.descripcion || "Sin descripción",
              fechaTentativa: data.fecha,
              franjaHoraria: data.franjaHoraria || "A coordinar",
            };

            if (__DEV__) {
              console.log(
                "🚀 Enviando petición al backend con payload:",
                payload,
              );
            }

            // 4. Enviamos la petición real a tu base de datos
            const response = await apiClient("/api/solicitudes", {
              method: "POST",
              body: JSON.stringify(payload),
            });

            if (response.ok) {
              if (__DEV__) {
                console.log(
                  "✅ ¡Solicitud guardada en la base de datos exitosamente!",
                );
              }
              Alert.alert("Éxito", "La solicitud se ha enviado correctamente.");
              setIsSolicitudModalVisible(false);
            } else {
              const err = await response.json();
              console.error("❌ Error del backend al guardar:", err);
              Alert.alert(
                "Error Backend",
                err.error || "Fallo en la base de datos.",
              );
            }
          } catch (error) {
            console.error("❌ Error de conexión:", error);
            Alert.alert("Error de Red", "No se pudo conectar con el servidor.");
          }
            }}
            professionalName={selectedPro?.usuario?.nombre || "Profesional"}
          />
        </React.Suspense>
      )}
    </View>
  );
}

interface ProfessionalCardProps {
  professional: Profesional;
  colors: ReturnType<typeof useTheme>;
  currentUserId?: string;
  onSelect: (pro: Profesional) => void;
  onContact: (pro: Profesional) => void;
  onRequest: (pro: Profesional) => void;
}

const ProfessionalCard = React.memo(function ProfessionalCard({
  professional,
  colors,
  currentUserId,
  onSelect,
  onContact,
  onRequest,
}: ProfessionalCardProps) {
  const isSelf =
    professional.usuario._id === currentUserId ||
    professional._id === currentUserId;

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onSelect(professional)}
      style={[
        styles.card,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: colors.backgroundSelected,
        },
      ]}
    >
      <View style={styles.cardHeader}>
        <UserAvatar
          uri={professional.usuario.fotoPerfil}
          name={`${professional.usuario.nombre} ${professional.usuario.apellido}`}
          size={50}
          style={styles.avatar}
        />
        <View style={styles.cardInfo}>
          <Text style={[styles.name, { color: colors.text }]}>
            {professional.usuario.nombre} {professional.usuario.apellido}
          </Text>
          <Text style={[styles.profesion, { color: colors.primary }]}>
            {professional.profesiones.map((p) => p.nombre).join(", ")}
          </Text>
          <View style={styles.metaRow}>
            {professional.usuario.calificacionPromedio !== undefined && (
              <View style={styles.rating}>
                <Ionicons name="star" size={14} color="#FBBF24" />
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  {professional.usuario.calificacionPromedio.toFixed(1)}
                </Text>
              </View>
            )}
            {professional.distanciaKm !== undefined && (
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                • {professional.distanciaKm.toFixed(1)} km
              </Text>
            )}
          </View>
        </View>
      </View>

      <View
        style={[
          styles.cardFooterRow,
          {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          },
        ]}
      >
        <View>
          {professional.tarifaBase !== undefined ? (
            <Text
              style={[
                styles.tarifa,
                { color: colors.text, fontSize: 14, fontWeight: "bold" },
              ]}
            >
              ${professional.tarifaBase}/hora
            </Text>
          ) : (
            <Text
              style={[
                styles.tarifaConsultar,
                { color: colors.textSecondary, fontSize: 12 },
              ]}
            >
              A convenir
            </Text>
          )}
        </View>

        {isSelf ? (
          <View style={styles.cardSelfBadge}>
            <Ionicons
              name="person-circle-outline"
              size={15}
              color={colors.textSecondary}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.cardSelfBadgeText, { color: colors.textSecondary }]}
            >
              Tu perfil
            </Text>
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <TouchableOpacity
              style={[
                styles.cardContactBtn,
                {
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  minWidth: 85,
                },
              ]}
              onPress={(e: any) => {
                e.stopPropagation?.();
                onContact(professional);
              }}
              activeOpacity={0.85}
            >
              <Ionicons
                name="chatbubble-ellipses"
                size={13}
                color="#FFFFFF"
                style={{ marginRight: 3 }}
              />
              <Text style={[styles.cardContactBtnText, { fontSize: 12 }]}>
                Contactar
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.cardContactBtn,
                {
                  backgroundColor: "#FFB74D",
                  borderWidth: 0,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  minWidth: 85,
                },
              ]}
              onPress={(e: any) => {
                e.stopPropagation?.();
                onRequest(professional);
              }}
              activeOpacity={0.85}
            >
              <Ionicons
                name="calendar-outline"
                size={13}
                color="#121826"
                style={{ marginRight: 3 }}
              />
              <Text
                style={[
                  styles.cardContactBtnText,
                  { color: "#121826", fontWeight: "bold", fontSize: 12 },
                ]}
              >
                Solicitar
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
});

const SkeletonCard = React.memo(function SkeletonCard({
  colors,
}: {
  colors: ReturnType<typeof useTheme>;
}) {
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
        <View style={[styles.avatar, { backgroundColor: colors.backgroundSelected }]} />
        <View style={styles.cardInfo}>
          <View
            style={[
              styles.skeletonLine,
              {
                width: "70%",
                backgroundColor: colors.backgroundSelected,
              },
            ]}
          />
          <View
            style={[
              styles.skeletonLine,
              {
                width: "45%",
                backgroundColor: colors.backgroundSelected,
              },
            ]}
          />
          <View
            style={[
              styles.skeletonLine,
              {
                width: "30%",
                backgroundColor: colors.backgroundSelected,
              },
            ]}
          />
        </View>
      </View>
      <View style={styles.cardFooterRow}>
        <View
          style={[
            styles.skeletonLine,
            { width: 90, backgroundColor: colors.backgroundSelected },
          ]}
        />
        <View
          style={[
            styles.skeletonBtn,
            { backgroundColor: colors.backgroundSelected },
          ]}
        />
      </View>
    </View>
  );
});

const ProfessionalListSkeleton = React.memo(function ProfessionalListSkeleton({
  colors,
}: {
  colors: ReturnType<typeof useTheme>;
}) {
  return (
    <View>
      {[0, 1, 2].map((index) => (
        <SkeletonCard key={index} colors={colors} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  loadingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  loadingPillText: { fontSize: 13, fontWeight: "600" },
  listContent: { paddingHorizontal: 16, paddingBottom: 40 },
  headerSection: { gap: 12, marginBottom: 12 },
  titleHeader: { paddingHorizontal: 8, marginBottom: 4 },
  title: { fontSize: 32, fontWeight: "800", letterSpacing: -0.5 },
  locationCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  locationHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  locationTitle: { fontSize: 16, fontWeight: "600" },
  locationButtons: { flexDirection: "row", gap: 8 },
  locationButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  locationButtonText: { fontSize: 14, fontWeight: "600" },
  locationStatus: { paddingVertical: 4 },
  locationStatusText: { fontSize: 13 },
  radiusSection: { gap: 8 },
  manualInput: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  warningBanner: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "flex-start",
  },
  warningText: { fontSize: 13, lineHeight: 18, flex: 1 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 16 },
  searchButton: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  searchButtonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  card: { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 12 },
  cardHeader: { flexDirection: "row", gap: 12, marginBottom: 8 },
  avatar: { width: 50, height: 50, borderRadius: 25 },
  skeletonLine: { height: 12, borderRadius: 6, marginBottom: 6 },
  skeletonBtn: { width: 120, height: 30, borderRadius: 8 },
  cardInfo: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: "600" },
  profesion: { fontSize: 14, fontWeight: "500" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  rating: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12 },
  tarifa: { fontSize: 14, fontWeight: "600" },
  tarifaConsultar: { fontSize: 13, fontStyle: "italic" },
  cardFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148, 163, 184, 0.2)",
  },
  cardContactBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF8C00",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  cardContactBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  cardSelfBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(148, 163, 184, 0.15)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  cardSelfBadgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  emptyContainer: {
    alignItems: "center",
    paddingVertical: 60,
    gap: 12,
  },
  emptyAction: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  emptyActionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  emptyText: { fontSize: 15, textAlign: "center" },
  filterToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterToggleText: { fontSize: 16, fontWeight: "600" },
  filtersPanel: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  filterLabel: { fontSize: 14, fontWeight: "600" },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  chipText: { fontSize: 14, fontWeight: "500" },
  priceRow: { flexDirection: "row", gap: 12 },
  priceInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  sortText: { fontSize: 14 },
  applyButton: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
});
