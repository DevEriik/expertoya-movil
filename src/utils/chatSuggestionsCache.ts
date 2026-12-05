import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Caché de sugerencias IA por usuario y solicitud.
 *
 * Evita pedir `/api/chat/:solicitudId/sugerencias-ia` cada vez que llega un
 * mensaje: se guarda el último resultado en memoria (lectura inmediata al
 * reabrir la conversación) y en AsyncStorage (sobrevive a reinicios). Se
 * aísla por usuario y se limpia en logout/401.
 */
const CACHE_PREFIX = "@expertoya:chat-suggestions:";

export interface CachedChatSuggestions {
  sugerencias: string[];
  variacion: number;
  storedAt: number;
}

const memoryCache = new Map<string, CachedChatSuggestions>();

const cacheKey = (userId: string, solicitudId: string) =>
  `${CACHE_PREFIX}${userId}:${solicitudId}`;

const memoryKey = (userId: string, solicitudId: string) =>
  `${userId}:${solicitudId}`;

const normalizeSugerencias = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === "string" && item.trim() !== "",
  );
};

const normalizeEntry = (value: unknown): CachedChatSuggestions | null => {
  if (!value || typeof value !== "object") return null;

  const parsed = value as Partial<CachedChatSuggestions>;
  const sugerencias = normalizeSugerencias(parsed.sugerencias);
  if (sugerencias.length === 0) return null;

  return {
    sugerencias,
    variacion:
      typeof parsed.variacion === "number" && parsed.variacion >= 0
        ? parsed.variacion
        : 0,
    storedAt: typeof parsed.storedAt === "number" ? parsed.storedAt : 0,
  };
};

/** Lectura sincrónica desde memoria; útil para el estado inicial del chat. */
export function getCachedChatSuggestionsSync(
  userId?: string | null,
  solicitudId?: string | null,
): CachedChatSuggestions | null {
  if (!userId || !solicitudId) return null;
  return memoryCache.get(memoryKey(userId, solicitudId)) ?? null;
}

export async function readCachedChatSuggestions(
  userId?: string | null,
  solicitudId?: string | null,
): Promise<CachedChatSuggestions | null> {
  if (!userId || !solicitudId) return null;

  const inMemory = getCachedChatSuggestionsSync(userId, solicitudId);
  if (inMemory) return inMemory;

  const key = cacheKey(userId, solicitudId);
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;

    const entry = normalizeEntry(JSON.parse(raw));
    if (!entry) {
      await AsyncStorage.removeItem(key).catch(() => {});
      return null;
    }

    memoryCache.set(memoryKey(userId, solicitudId), entry);
    return entry;
  } catch {
    await AsyncStorage.removeItem(key).catch(() => {});
    return null;
  }
}

export async function writeCachedChatSuggestions(
  userId: string | null | undefined,
  solicitudId: string | null | undefined,
  sugerencias: string[],
  variacion: number,
): Promise<void> {
  if (!userId || !solicitudId) return;

  const normalized = normalizeSugerencias(sugerencias);
  if (normalized.length === 0) return;

  const entry: CachedChatSuggestions = {
    sugerencias: normalized,
    variacion: Number.isFinite(variacion) && variacion >= 0 ? variacion : 0,
    storedAt: Date.now(),
  };

  memoryCache.set(memoryKey(userId, solicitudId), entry);

  try {
    await AsyncStorage.setItem(
      cacheKey(userId, solicitudId),
      JSON.stringify(entry),
    );
  } catch {
    // La caché es una optimización: un fallo de storage no debe romper el chat.
  }
}

export async function clearChatSuggestionsCache(
  userId?: string | null,
): Promise<void> {
  if (userId) {
    for (const key of Array.from(memoryCache.keys())) {
      if (key.startsWith(`${userId}:`)) memoryCache.delete(key);
    }
  } else {
    memoryCache.clear();
  }

  try {
    const keys = await AsyncStorage.getAllKeys();
    const prefix = userId ? `${CACHE_PREFIX}${userId}:` : CACHE_PREFIX;
    const keysToRemove = keys.filter((key) => key.startsWith(prefix));
    if (keysToRemove.length > 0) {
      await AsyncStorage.removeMany(keysToRemove);
    }
  } catch {
    // No bloquear logout/401 por un fallo de almacenamiento.
  }
}
