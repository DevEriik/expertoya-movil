import AsyncStorage from "@react-native-async-storage/async-storage";

export interface ApiCachePolicy {
  /** Tiempo durante el cual la entrada se considera fresca. */
  ttlMs: number;
  /** Tiempo adicional durante el cual se puede servir stale + revalidar. */
  staleMs?: number;
  /** Solo los catálogos no sensibles se persisten en AsyncStorage. */
  persist?: boolean;
}

export interface ApiCacheEntry {
  data: unknown;
  status: number;
  storedAt: number;
  expiresAt: number;
  staleUntil: number;
  persist: boolean;
}

const CACHE_PREFIX = "@expertoya:api-cache:";
const HOUR_MS = 60 * 60 * 1000;

const memoryCache = new Map<string, ApiCacheEntry>();
let cacheGeneration = 0;

const POLICIES: Array<{ path: RegExp; policy: ApiCachePolicy }> = [
  {
    path: /^\/api\/profesiones$/,
    policy: { ttlMs: 24 * HOUR_MS, staleMs: 7 * 24 * HOUR_MS, persist: true },
  },
  {
    path: /^\/api\/professionals\/oficios$/,
    policy: { ttlMs: 24 * HOUR_MS, staleMs: 7 * 24 * HOUR_MS, persist: true },
  },
  {
    path: /^\/api\/profesionales\/buscar$/,
    policy: { ttlMs: 45_000, staleMs: 45_000 },
  },
  {
    path: /^\/api\/professionals\/public\/[^/]+$/,
    policy: { ttlMs: 3 * 60_000, staleMs: 3 * 60_000 },
  },
  {
    path: /^\/api\/professionals\/[^/]+\/reviews$/,
    // Las reseñas cambian poco; 8 min evita pedirlas en cada apertura.
    policy: { ttlMs: 8 * 60_000, staleMs: 8 * 60_000 },
  },
  {
    path: /^\/api\/notificaciones$/,
    policy: { ttlMs: 45_000, staleMs: 45_000 },
  },
  {
    path: /^\/api\/chat\/conversaciones$/,
    policy: { ttlMs: 45_000, staleMs: 45_000 },
  },
  {
    path: /^\/api\/solicitudes\/(recibidas|mias)$/,
    policy: { ttlMs: 45_000, staleMs: 45_000 },
  },
  {
    path: /^\/api\/payments\/profesional\/resumen$/,
    // El saldo escrow cambia cuando se libera un pago: 30 s es un buen
    // equilibrio entre respuesta instantánea y frescura.
    policy: { ttlMs: 30_000, staleMs: 30_000 },
  },
  {
    path: /^\/api\/professionals\/services$/,
    policy: { ttlMs: 45_000, staleMs: 45_000 },
  },
  {
    path: /^\/api\/professionals\/profile$/,
    policy: { ttlMs: 60_000, staleMs: 60_000 },
  },
  {
    path: /^\/api\/professionals\/availability$/,
    policy: { ttlMs: 60_000, staleMs: 60_000 },
  },
];

const pathOf = (endpoint: string): string => endpoint.split("?")[0];

export function getCachePolicy(endpoint: string): ApiCachePolicy | null {
  const path = pathOf(endpoint);
  const match = POLICIES.find((entry) => entry.path.test(path));
  return match?.policy ?? null;
}

export function getCacheGeneration(): number {
  return cacheGeneration;
}

export async function readCacheEntry(
  key: string,
  allowPersisted: boolean,
): Promise<ApiCacheEntry | null> {
  const inMemory = memoryCache.get(key);
  if (inMemory) return inMemory;

  if (!allowPersisted) return null;

  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as ApiCacheEntry;
    if (
      !parsed ||
      typeof parsed.storedAt !== "number" ||
      typeof parsed.expiresAt !== "number" ||
      typeof parsed.staleUntil !== "number" ||
      typeof parsed.status !== "number"
    ) {
      await AsyncStorage.removeItem(`${CACHE_PREFIX}${key}`);
      return null;
    }

    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    await AsyncStorage.removeItem(`${CACHE_PREFIX}${key}`).catch(() => {});
    return null;
  }
}

export function writeCacheEntry(
  key: string,
  data: unknown,
  status: number,
  policy: ApiCachePolicy,
  generation: number,
): void {
  // Si hubo logout/401 o una mutación mientras la request estaba en vuelo,
  // no escribir una respuesta vieja.
  if (generation !== cacheGeneration) return;

  const now = Date.now();
  const entry: ApiCacheEntry = {
    data,
    status,
    storedAt: now,
    expiresAt: now + policy.ttlMs,
    staleUntil: now + policy.ttlMs + (policy.staleMs ?? 0),
    persist: Boolean(policy.persist),
  };

  memoryCache.set(key, entry);

  if (policy.persist) {
    AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(entry)).catch(
      () => {},
    );
  }
}

/**
 * Lee una entrada de la caché en memoria sin await, para hidratar el estado
 * inicial de una pantalla antes del primer render. Devuelve null si la
 * entrada ya superó su ventana stale o no existe en memoria.
 */
export function peekCacheEntry(key: string): ApiCacheEntry | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;

  if (Date.now() > entry.staleUntil) {
    memoryCache.delete(key);
    return null;
  }

  return entry;
}

/** Variante tipada para endpoints GET. */
export function peekCachedJson<T>(endpoint: string): T | null {
  const entry = peekCacheEntry(`GET:${endpoint}`);
  return entry ? (entry.data as T) : null;
}

export function createCachedResponse(entry: ApiCacheEntry): Response {
  const body = entry.data === undefined ? "null" : JSON.stringify(entry.data);
  return new Response(body, {
    status: entry.status,
    headers: {
      "Content-Type": "application/json",
      "X-Expertoya-Cache": "HIT",
    },
  });
}

function invalidationPrefixes(endpoint: string): string[] {
  const path = pathOf(endpoint);

  if (path.startsWith("/api/professionals/services")) {
    return ["/api/professionals/services", "/api/professionals/public/"];
  }
  if (path.startsWith("/api/professionals/profile")) {
    return [
      "/api/professionals/profile",
      "/api/professionals/public/",
      "/api/profesionales/buscar",
    ];
  }
  if (path.startsWith("/api/professionals/availability")) {
    return ["/api/professionals/availability", "/api/professionals/public/"];
  }
  if (path.startsWith("/api/reviews")) {
    return ["/api/professionals/"];
  }
  if (path.startsWith("/api/payments")) {
    return ["/api/payments", "/api/solicitudes"];
  }
  if (path.startsWith("/api/solicitudes")) {
    return ["/api/solicitudes", "/api/chat"];
  }
  if (path.startsWith("/api/chat")) {
    return ["/api/chat"];
  }
  if (path.startsWith("/api/notificaciones")) {
    return ["/api/notificaciones"];
  }
  if (path.startsWith("/api/usuarios")) {
    return [
      "/api/usuarios",
      "/api/professionals/profile",
      "/api/profesionales/buscar",
    ];
  }
  if (path.startsWith("/api/auth")) {
    return ["/api/"];
  }

  // Ante una mutación no mapeada, preferimos no servir datos potencialmente
  // inconsistentes.
  return ["/api/"];
}

export async function invalidateApiCache(endpoint: string): Promise<void> {
  cacheGeneration += 1;

  const prefixes = invalidationPrefixes(endpoint);
  const shouldRemove = (key: string) =>
    prefixes.some((prefix) => key.includes(prefix));

  for (const key of Array.from(memoryCache.keys())) {
    if (shouldRemove(key)) memoryCache.delete(key);
  }

  try {
    const keys = await AsyncStorage.getAllKeys();
    const keysToRemove = keys.filter(
      (key) => key.startsWith(CACHE_PREFIX) && shouldRemove(key),
    );
    if (keysToRemove.length > 0) {
      await AsyncStorage.removeMany(keysToRemove);
    }
  } catch {
    // La caché en memoria ya quedó invalidada; el fallo de storage no debe
    // romper la mutación.
  }
}

export async function clearApiCache(): Promise<void> {
  cacheGeneration += 1;
  memoryCache.clear();

  try {
    const keys = await AsyncStorage.getAllKeys();
    const keysToRemove = keys.filter((key) => key.startsWith(CACHE_PREFIX));
    if (keysToRemove.length > 0) {
      await AsyncStorage.removeMany(keysToRemove);
    }
  } catch {
    // La caché en memoria ya quedó limpia.
  }
}
