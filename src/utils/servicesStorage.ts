import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";
import { ServicioPublicadoItem } from "@/types/service";
import { apiClient } from "./api";
import { invalidateApiCache } from "./apiCache";
import { deleteToken, getToken } from "./secureStore";
import { getSessionHint } from "./sessionCache";

/**
 * Caché local de los servicios publicados por el usuario.
 *
 * - La lista propia se guarda en AsyncStorage, aislada por usuario, porque
 *   puede ser grande y no es información sensible. Keychain queda solo para
 *   el token y datos sensibles.
 * - Se sirve primero la copia local y se revalida contra la red en segundo
 *   plano (stale-while-revalidate).
 * - La clave vieja de Keychain se migra una sola vez y se elimina.
 */
const LEGACY_STORAGE_KEY = "expertoya_user_services";
const STORAGE_PREFIX = "@expertoya:user-services:";
const SERVICES_CHANGED_EVENT = "servicesChanged";
const SERVICES_SYNCED_EVENT = "servicesSynced";
const PUBLIC_SERVICES_CHANGED_EVENT = "publicServicesChanged";
const SERVICES_REVALIDATE_INTERVAL_MS = 30_000;
const PUBLIC_SERVICES_TTL_MS = 3 * 60_000;

export const MAX_ACTIVE_SERVICES = 30;

const DEFAULT_SERVICES: ServicioPublicadoItem[] = [
  {
    id: "1",
    oficio_id: 3,
    nombre_oficio: "Electricista",
    titulo_servicio: "Reparación de Tablero Eléctrico",
    descripcion_servicio:
      "Diagnóstico preventivo y correctivo, cambio de llaves térmicas y disyuntor diferencial bajo normativa IRAM. Incluye revisión de puesta a tierra y medición de cargas para evitar sobrecalentamientos.",
    costo_estimado: 45000,
    duracion_estimada: "2-3 horas",
    fotos_servicio: [
      "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=600&auto=format&fit=crop",
    ],
    servicio_activo: true,
  },
  {
    id: "2",
    oficio_id: 3,
    nombre_oficio: "Electricista",
    titulo_servicio: "Instalación de Tomacorrientes y Llaves de Luz",
    descripcion_servicio:
      "Instalación de bocas nuevas, llaves combinadas y tomas de alto consumo para aires acondicionados con materiales ignífugos normados.",
    costo_estimado: 15000,
    duracion_estimada: "1 hora",
    fotos_servicio: [
      "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?q=80&w=600&auto=format&fit=crop",
    ],
    servicio_activo: true,
  },
];

type ServicesMemoryCache = {
  userId: string | null;
  list: ServicioPublicadoItem[];
};

let inMemoryServices: ServicesMemoryCache | null = null;
let resolvedUserId: string | null = null;
let servicesGeneration = 0;
let lastServicesRevalidatedAt = 0;
let servicesRevalidation: Promise<ServicioPublicadoItem[] | null> | null = null;

let legacyMigration: {
  userId: string;
  promise: Promise<ServicioPublicadoItem[] | null>;
} | null = null;

const publicServicesCache = new Map<
  string,
  { data: ServicioPublicadoItem[]; storedAt: number }
>();
const publicServicesInFlight = new Map<
  string,
  Promise<ServicioPublicadoItem[]>
>();
let publicServicesGeneration = 0;

const storageKeyFor = (userId: string) => `${STORAGE_PREFIX}${userId}`;

const resolveUserId = async (): Promise<string | null> => {
  if (resolvedUserId) return resolvedUserId;

  try {
    const hint = await getSessionHint();
    const userId = hint?.usuario?.id;
    if (userId) resolvedUserId = userId;
  } catch {
    // Sin hint de sesión se puede operar en memoria, sin persistir por usuario.
  }

  return resolvedUserId;
};

const toServicesList = (value: unknown): ServicioPublicadoItem[] | null => {
  if (!Array.isArray(value)) return null;

  return value.filter(
    (item): item is ServicioPublicadoItem =>
      Boolean(item && typeof item === "object" && "id" in (item as object)),
  );
};

const parseRawServices = (
  raw: string | null,
): ServicioPublicadoItem[] | null => {
  if (!raw) return null;

  try {
    return toServicesList(JSON.parse(raw));
  } catch {
    return null;
  }
};

const areServicesEqual = (
  a: ServicioPublicadoItem[],
  b: ServicioPublicadoItem[],
): boolean => JSON.stringify(a) === JSON.stringify(b);

const getMemoryServices = (
  userId: string | null,
): ServicioPublicadoItem[] | null => {
  if (!inMemoryServices || inMemoryServices.userId !== userId) return null;
  return inMemoryServices.list;
};

const setMemoryServices = (
  userId: string | null,
  list: ServicioPublicadoItem[],
): void => {
  inMemoryServices = { userId, list: [...list] };
};

const readPersistedServices = async (
  userId: string | null,
): Promise<ServicioPublicadoItem[] | null> => {
  if (!userId) return null;

  const key = storageKeyFor(userId);
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;

    const parsed = parseRawServices(raw);
    if (parsed === null) {
      await AsyncStorage.removeItem(key).catch(() => {});
      return null;
    }

    return parsed;
  } catch {
    await AsyncStorage.removeItem(key).catch(() => {});
    return null;
  }
};

const migrateLegacyServices = (
  userId: string | null,
  hasPersistedCache: boolean,
): Promise<ServicioPublicadoItem[] | null> => {
  if (!userId) return Promise.resolve(null);
  if (legacyMigration?.userId === userId) return legacyMigration.promise;

  const promise = (async () => {
    let raw: string | null = null;
    try {
      raw = await getToken(LEGACY_STORAGE_KEY);
    } catch {
      return null;
    }

    if (!raw) return null;

    let legacyList: ServicioPublicadoItem[] | null = null;
    try {
      legacyList = toServicesList(JSON.parse(raw));
    } catch {
      // JSON corrupto: se descarta la clave vieja más abajo.
      legacyList = null;
    }

    if (legacyList !== null && !hasPersistedCache) {
      try {
        await AsyncStorage.setItem(
          storageKeyFor(userId),
          JSON.stringify(legacyList),
        );
      } catch {
        // Si la escritura falla, se conserva Keychain para reintentar luego.
        return legacyList;
      }
    }

    try {
      await deleteToken(LEGACY_STORAGE_KEY);
    } catch {
      // La migración no debe romper la carga de servicios.
    }

    return legacyList;
  })();

  legacyMigration = { userId, promise };
  return promise;
};

const persistServices = async (
  userId: string | null,
  list: ServicioPublicadoItem[],
): Promise<void> => {
  if (!userId) return;

  const key = storageKeyFor(userId);
  try {
    await AsyncStorage.setItem(key, JSON.stringify(list));

    // Si mientras se escribía ocurrió logout/401 o una actualización más
    // reciente, dejar en disco el estado actual y no el que llegó tarde.
    const latest = inMemoryServices;
    if (!latest || latest.userId !== userId) {
      await AsyncStorage.removeItem(key).catch(() => {});
    } else if (!areServicesEqual(latest.list, list)) {
      await AsyncStorage.setItem(key, JSON.stringify(latest.list)).catch(
        () => {},
      );
    }
  } catch (err) {
    console.error("Error al persistir servicios:", err);
  }
};

const fetchServicesFromNetwork = async (
  userId: string | null,
): Promise<ServicioPublicadoItem[] | null> => {
  const generation = servicesGeneration;

  try {
    const res = await apiClient("/api/professionals/services");
    if (!res.ok) return null;

    const data = await res.json();
    if (generation !== servicesGeneration) return null;
    if (!Array.isArray(data)) return null;

    // Si la sesión cambió mientras la request estaba en vuelo, descartar.
    const currentUserId = await resolveUserId();
    if (currentUserId !== userId) return null;

    return toServicesList(data);
  } catch {
    return null;
  }
};

const startServicesRevalidation = (
  userId: string | null,
  baseList: ServicioPublicadoItem[] | null,
  force = false,
): Promise<ServicioPublicadoItem[] | null> => {
  if (servicesRevalidation) return servicesRevalidation;

  if (
    !force &&
    Date.now() - lastServicesRevalidatedAt < SERVICES_REVALIDATE_INTERVAL_MS
  ) {
    return Promise.resolve(baseList);
  }

  const generation = servicesGeneration;
  lastServicesRevalidatedAt = Date.now();

  let request: Promise<ServicioPublicadoItem[] | null>;
  request = (async () => {
    const fresh = await fetchServicesFromNetwork(userId);
    if (!fresh || generation !== servicesGeneration) return baseList;

    const previous =
      inMemoryServices?.userId === userId ? inMemoryServices.list : baseList;

    if (!previous || !areServicesEqual(previous, fresh)) {
      setMemoryServices(userId, fresh);
      await persistServices(userId, fresh);
      if (generation === servicesGeneration) {
        DeviceEventEmitter.emit(SERVICES_CHANGED_EVENT);
      }
    }

    return fresh;
  })()
    .catch(() => baseList)
    .finally(() => {
      if (servicesRevalidation === request) {
        servicesRevalidation = null;
      }
      DeviceEventEmitter.emit(SERVICES_SYNCED_EVENT);
    });

  servicesRevalidation = request;
  return request;
};

const applyServicesMutation = async (
  userId: string | null,
  list: ServicioPublicadoItem[],
): Promise<void> => {
  // Invalida revalidaciones en vuelo para que no pisen el resultado local.
  servicesGeneration += 1;

  setMemoryServices(userId, list);
  lastServicesRevalidatedAt = Date.now();

  await persistServices(userId, list);

  // Los servicios públicos del propio profesional pueden haber cambiado.
  publicServicesGeneration += 1;
  publicServicesCache.clear();
  publicServicesInFlight.clear();

  // También invalidamos la caché HTTP del perfil público y de la lista de
  // servicios, por si la mutación se resolvió con el fallback local sin red.
  void invalidateApiCache("/api/professionals/services");

  DeviceEventEmitter.emit(SERVICES_CHANGED_EVENT);
};

const fetchPublicServices = (
  professionalId: string,
): Promise<ServicioPublicadoItem[]> => {
  const inFlight = publicServicesInFlight.get(professionalId);
  if (inFlight) return inFlight;

  const generation = publicServicesGeneration;

  let request: Promise<ServicioPublicadoItem[]>;
  request = (async () => {
    try {
      const res = await apiClient(
        `/api/professionals/public/${professionalId}/services`,
        {
          useToken: false,
        },
      );

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && generation === publicServicesGeneration) {
          const list = data as ServicioPublicadoItem[];
          const previous = publicServicesCache.get(professionalId);

          publicServicesCache.set(professionalId, {
            data: list,
            storedAt: Date.now(),
          });

          if (!previous || !areServicesEqual(previous.data, list)) {
            DeviceEventEmitter.emit(PUBLIC_SERVICES_CHANGED_EVENT, {
              professionalId,
              services: list,
            });
          }

          return list;
        }
      }
    } catch (err) {
      console.warn("Error obteniendo servicios públicos del profesional:", err);
    }

    return publicServicesCache.get(professionalId)?.data ?? [];
  })().finally(() => {
    if (publicServicesInFlight.get(professionalId) === request) {
      publicServicesInFlight.delete(professionalId);
    }
  });

  publicServicesInFlight.set(professionalId, request);
  return request;
};

export const getServices = async (): Promise<ServicioPublicadoItem[]> => {
  const userId = await resolveUserId();

  const memory = getMemoryServices(userId);
  if (memory !== null) {
    void migrateLegacyServices(userId, true);
    void startServicesRevalidation(userId, memory);
    return [...memory];
  }

  const persisted = await readPersistedServices(userId);
  if (persisted !== null) {
    setMemoryServices(userId, persisted);
    void migrateLegacyServices(userId, true);
    void startServicesRevalidation(userId, persisted);
    return [...persisted];
  }

  const migrated = await migrateLegacyServices(userId, false);
  if (migrated !== null) {
    setMemoryServices(userId, migrated);
    void startServicesRevalidation(userId, migrated);
    return [...migrated];
  }

  // Primera carga sin caché: es la única vez que se espera la red.
  const fresh = await startServicesRevalidation(userId, null, true);
  return fresh ?? [];
};

/**
 * Permite a la UI mostrar un indicador discreto mientras la revalidación en
 * segundo plano disparada por `getServices` sigue en curso.
 */
export const getPendingServicesRevalidation = (): Promise<
  ServicioPublicadoItem[] | null
> | null => servicesRevalidation;

/**
 * Caché SWR por profesional para los servicios públicos.
 * - Fresco (< 3 min): se devuelve al instante sin red.
 * - Vencido: se devuelve la copia al instante y se revalida en segundo plano.
 * - Sin copia: se espera la primera respuesta de red.
 */
export const getPublicServicesByProfessionalId = async (
  professionalId: string,
): Promise<ServicioPublicadoItem[]> => {
  if (!professionalId) return [];

  const cached = publicServicesCache.get(professionalId);
  if (cached) {
    const isFresh = Date.now() - cached.storedAt < PUBLIC_SERVICES_TTL_MS;
    if (!isFresh) {
      void fetchPublicServices(professionalId);
    }
    return [...cached.data];
  }

  return fetchPublicServices(professionalId);
};

/**
 * Invalida la caché de servicios públicos de un profesional o de todos.
 * Se usa desde mutaciones que pueden cambiar lo que ve el cliente.
 */
export const invalidatePublicServicesCache = (
  professionalId?: string,
): void => {
  publicServicesGeneration += 1;
  if (professionalId) {
    publicServicesCache.delete(professionalId);
    publicServicesInFlight.delete(professionalId);
  } else {
    publicServicesCache.clear();
    publicServicesInFlight.clear();
  }
};

export const getServiceById = async (
  id: string,
): Promise<ServicioPublicadoItem | undefined> => {
  const all = await getServices();
  return all.find((s) => s.id === id);
};

export const saveService = async (
  serviceData: Omit<ServicioPublicadoItem, "id"> & { id?: string },
): Promise<ServicioPublicadoItem> => {
  const isEditing = Boolean(serviceData.id);

  // 1. Validar límite local si se intenta guardar como activo
  if (serviceData.servicio_activo) {
    const current = await getServices();
    const activeCount = current.filter(
      (s) => s.servicio_activo && (!isEditing || s.id !== serviceData.id),
    ).length;
    if (activeCount >= MAX_ACTIVE_SERVICES) {
      throw new Error(
        `Límite alcanzado: Tienes ${MAX_ACTIVE_SERVICES} servicios activos. Pausa o elimina uno para activar este servicio.`,
      );
    }
  }

  // 2. Intentar guardar en backend
  try {
    const endpoint = isEditing
      ? `/api/professionals/services/${serviceData.id}`
      : "/api/professionals/services";
    const method = isEditing ? "PUT" : "POST";

    const res = await apiClient(endpoint, {
      method,
      body: JSON.stringify(serviceData),
    });

    if (res.ok) {
      const json = await res.json();
      const saved: ServicioPublicadoItem = json.servicio || json;
      await syncLocalAfterSave(saved, isEditing);
      return saved;
    } else {
      const errJson = await res.json().catch(() => null);
      if (errJson?.error) {
        throw new Error(errJson.error);
      }
    }
  } catch (err: any) {
    if (err.message && err.message.includes("Límite")) {
      throw err;
    }
    console.warn(
      "Backend no disponible para guardar servicio, usando local fallback:",
      err.message,
    );
  }

  // 3. Fallback local si backend no responde
  const current = await getServices();
  let savedItem: ServicioPublicadoItem;
  let updatedList: ServicioPublicadoItem[];

  if (isEditing) {
    savedItem = { ...serviceData, id: serviceData.id! };
    updatedList = current.map((s) => (s.id === savedItem.id ? savedItem : s));
  } else {
    savedItem = {
      ...serviceData,
      id: Date.now().toString(),
      creado_en: new Date().toISOString(),
    };
    updatedList = [savedItem, ...current];
  }

  await applyServicesMutation(await resolveUserId(), updatedList);
  return savedItem;
};

const syncLocalAfterSave = async (
  item: ServicioPublicadoItem,
  isEditing: boolean,
) => {
  const userId = await resolveUserId();
  const current = getMemoryServices(userId) ?? (await getServices());
  let updated: ServicioPublicadoItem[];
  if (isEditing) {
    updated = current.map((s) => (s.id === item.id ? item : s));
  } else {
    updated = [item, ...current];
  }
  await applyServicesMutation(userId, updated);
};

export const toggleServiceStatus = async (
  id: string,
): Promise<ServicioPublicadoItem> => {
  const current = await getServices();
  const existing = current.find((s) => s.id === id);
  if (!existing) {
    throw new Error("Servicio no encontrado.");
  }

  const newStatus = !existing.servicio_activo;

  if (newStatus) {
    const activeCount = current.filter(
      (s) => s.servicio_activo && s.id !== id,
    ).length;
    if (activeCount >= MAX_ACTIVE_SERVICES) {
      throw new Error(
        `Límite alcanzado: Ya cuentas con el máximo de ${MAX_ACTIVE_SERVICES} servicios activos. Pausa otro servicio primero.`,
      );
    }
  }

  try {
    const res = await apiClient(`/api/professionals/services/${id}`, {
      method: "PUT",
      body: JSON.stringify({ servicio_activo: newStatus }),
    });
    if (res.ok) {
      const json = await res.json();
      const updated: ServicioPublicadoItem = json.servicio || {
        ...existing,
        servicio_activo: newStatus,
      };
      await syncLocalAfterSave(updated, true);
      return updated;
    }
  } catch {
    // fallback
  }

  const updatedItem: ServicioPublicadoItem = {
    ...existing,
    servicio_activo: newStatus,
  };
  const updatedList = current.map((s) => (s.id === id ? updatedItem : s));
  await applyServicesMutation(await resolveUserId(), updatedList);
  return updatedItem;
};

export const deleteService = async (id: string): Promise<void> => {
  try {
    await apiClient(`/api/professionals/services/${id}`, {
      method: "DELETE",
    });
  } catch {
    // fallback
  }

  const userId = await resolveUserId();
  const current = getMemoryServices(userId) ?? (await getServices());
  const updatedList = current.filter((s) => s.id !== id);
  await applyServicesMutation(userId, updatedList);
};

export const getActiveServicesCount = async (): Promise<number> => {
  const all = await getServices();
  return all.filter((s) => s.servicio_activo).length;
};

/**
 * Limpia la caché de servicios propia y las cachés públicas en memoria.
 * Se usa en logout y 401 para no filtrar datos entre sesiones.
 */
export const clearServicesCache = async (): Promise<void> => {
  servicesGeneration += 1;
  publicServicesGeneration += 1;

  inMemoryServices = null;
  resolvedUserId = null;
  lastServicesRevalidatedAt = 0;
  servicesRevalidation = null;
  legacyMigration = null;
  publicServicesCache.clear();
  publicServicesInFlight.clear();

  try {
    const keys = await AsyncStorage.getAllKeys();
    const keysToRemove = keys.filter((key) => key.startsWith(STORAGE_PREFIX));
    if (keysToRemove.length > 0) {
      await AsyncStorage.removeMany(keysToRemove);
    }
  } catch {
    // No bloquear logout/401 por un fallo de almacenamiento.
  }

  try {
    await deleteToken(LEGACY_STORAGE_KEY);
  } catch {
    // La clave vieja es solo una optimización.
  }
};
