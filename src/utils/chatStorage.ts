import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";
import type { ChatSession, UserRole } from "@/types/chat";
import { deleteToken, getToken } from "./secureStore";

/**
 * Preferencias y caché de la bandeja de chat.
 *
 * - Las preferencias (ocultos, archivados, vaciados y avisos descartados) se
 *   guardan en una única clave JSON por usuario en AsyncStorage. Keychain queda
 *   solo para datos sensibles.
 * - Las claves viejas de Keychain se migran una sola vez, de forma idempotente.
 * - La lista de conversaciones se cachea en memoria por usuario y rol para
 *   pintarla al instante y evitar pedirla de nuevo dentro del TTL.
 */
const PREFERENCES_PREFIX = "@expertoya:chat-preferences:";
const LEGACY_KEYS = [
  "hidden_chats",
  "archived_chats",
  "cleared_chats_at",
  "dismissed_incoming_chats",
] as const;

export const CHAT_CONVERSATIONS_TTL_MS = 30_000;
export const CHAT_CONVERSATION_ACTIVITY_EVENT = "chatConversationActivity";

let storageGeneration = 0;

export interface ChatPreferences {
  hiddenChatIds: string[];
  archivedChatIds: string[];
  clearedAtByChat: Record<string, number>;
  dismissedIncomingChatIds: string[];
}

export const DEFAULT_CHAT_PREFERENCES: ChatPreferences = {
  hiddenChatIds: [],
  archivedChatIds: [],
  clearedAtByChat: {},
  dismissedIncomingChatIds: [],
};

export interface ChatConversationActivityPayload {
  chatId: string;
  kind: "message" | "read";
  text?: string;
  timestamp?: string;
  senderId?: string | null;
}

const preferencesKey = (userId: string) => `${PREFERENCES_PREFIX}${userId}`;

const legacyKeyFor = (base: string, userId: string) => `${base}_${userId}`;

const clonePreferences = (prefs: ChatPreferences): ChatPreferences => ({
  hiddenChatIds: [...prefs.hiddenChatIds],
  archivedChatIds: [...prefs.archivedChatIds],
  clearedAtByChat: { ...prefs.clearedAtByChat },
  dismissedIncomingChatIds: [...prefs.dismissedIncomingChatIds],
});

const toStringList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value.filter(
        (item): item is string => typeof item === "string" && item.length > 0,
      ),
    ),
  );
};

const toClearedRecord = (value: unknown): Record<string, number> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const result: Record<string, number> = {};
  for (const [chatId, rawTimestamp] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const timestamp =
      typeof rawTimestamp === "number"
        ? rawTimestamp
        : Number(rawTimestamp);

    if (chatId && Number.isFinite(timestamp)) {
      result[chatId] = timestamp;
    }
  }
  return result;
};

const normalizePreferences = (value: unknown): ChatPreferences => {
  if (!value || typeof value !== "object") return clonePreferences(DEFAULT_CHAT_PREFERENCES);

  const raw = value as Partial<ChatPreferences>;
  return {
    hiddenChatIds: toStringList(raw.hiddenChatIds),
    archivedChatIds: toStringList(raw.archivedChatIds),
    clearedAtByChat: toClearedRecord(raw.clearedAtByChat),
    dismissedIncomingChatIds: toStringList(raw.dismissedIncomingChatIds),
  };
};

const parseArrayResult = (
  result: PromiseSettledResult<string | null>,
): string[] | null => {
  if (result.status !== "fulfilled" || !result.value) return null;

  try {
    return toStringList(JSON.parse(result.value));
  } catch {
    return null;
  }
};

const parseRecordResult = (
  result: PromiseSettledResult<string | null>,
): Record<string, number> | null => {
  if (result.status !== "fulfilled" || !result.value) return null;

  try {
    return toClearedRecord(JSON.parse(result.value));
  } catch {
    return null;
  }
};

const migrateLegacyPreferences = async (
  userId: string,
): Promise<ChatPreferences> => {
  const generation = storageGeneration;
  const legacyKeys = LEGACY_KEYS.map((base) => legacyKeyFor(base, userId));

  // Las cuatro lecturas de Keychain se hacen en paralelo y ningún fallo
  // aislado impide recuperar el resto de preferencias.
  const results = await Promise.allSettled(
    legacyKeys.map((key) => getToken(key)),
  );

  const migrated: ChatPreferences = {
    hiddenChatIds: parseArrayResult(results[0]) ?? [],
    archivedChatIds: parseArrayResult(results[1]) ?? [],
    clearedAtByChat: parseRecordResult(results[2]) ?? {},
    dismissedIncomingChatIds: parseArrayResult(results[3]) ?? [],
  };

  // Si hubo logout/401 mientras se leía Keychain, no se reescribe la clave.
  if (generation !== storageGeneration) return migrated;

  try {
    await AsyncStorage.setItem(
      preferencesKey(userId),
      JSON.stringify(migrated),
    );
  } catch {
    // Si no se pudo persistir, se conservan las claves viejas para reintentar.
    return migrated;
  }

  if (generation !== storageGeneration) {
    await AsyncStorage.removeItem(preferencesKey(userId)).catch(() => {});
    return migrated;
  }

  await Promise.allSettled(legacyKeys.map((key) => deleteToken(key)));
  return migrated;
};

const memoryPreferences = new Map<string, ChatPreferences>();
const loadingPreferences = new Map<string, Promise<ChatPreferences>>();
const preferenceWrites = new Map<string, Promise<void>>();

export const getMemoryChatPreferences = (
  userId?: string | null,
): ChatPreferences | null => {
  if (!userId) return null;
  const prefs = memoryPreferences.get(userId);
  return prefs ? clonePreferences(prefs) : null;
};

export const loadChatPreferences = async (
  userId: string,
): Promise<ChatPreferences> => {
  const cached = memoryPreferences.get(userId);
  if (cached) return clonePreferences(cached);

  const pending = loadingPreferences.get(userId);
  if (pending) return clonePreferences(await pending);

  const request = (async () => {
    const generation = storageGeneration;
    let raw: string | null = null;

    try {
      raw = await AsyncStorage.getItem(preferencesKey(userId));
    } catch {
      // Si el almacenamiento falla no escribimos nada para no pisar datos
      // existentes; se reintenta en la próxima carga.
      return clonePreferences(DEFAULT_CHAT_PREFERENCES);
    }

    if (generation !== storageGeneration) {
      return clonePreferences(DEFAULT_CHAT_PREFERENCES);
    }

    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const normalized = normalizePreferences(parsed);
          const latest = memoryPreferences.get(userId);
          if (latest) return clonePreferences(latest);
          if (generation !== storageGeneration) {
            return clonePreferences(DEFAULT_CHAT_PREFERENCES);
          }

          memoryPreferences.set(userId, normalized);
          return clonePreferences(normalized);
        }
      } catch {
        // JSON corrupto: se descarta la clave y se intenta migrar.
      }

      await AsyncStorage.removeItem(preferencesKey(userId)).catch(() => {});
    }

    const migrated = await migrateLegacyPreferences(userId);
    if (generation !== storageGeneration) {
      return clonePreferences(DEFAULT_CHAT_PREFERENCES);
    }

    const latest = memoryPreferences.get(userId);
    if (latest) return clonePreferences(latest);

    memoryPreferences.set(userId, migrated);
    return clonePreferences(migrated);
  })();

  loadingPreferences.set(userId, request);
  request
    .then(
      () => {
        if (loadingPreferences.get(userId) === request) {
          loadingPreferences.delete(userId);
        }
      },
      () => {
        if (loadingPreferences.get(userId) === request) {
          loadingPreferences.delete(userId);
        }
      },
    )
    .catch(() => {});

  return request;
};

export const saveChatPreferences = (
  userId: string,
  preferences: ChatPreferences,
): Promise<void> => {
  const normalized = normalizePreferences(preferences);
  memoryPreferences.set(userId, normalized);

  const generation = storageGeneration;

  // Encadena las escrituras para que dos cambios rápidos no se guarden fuera
  // de orden.
  const previous = preferenceWrites.get(userId) ?? Promise.resolve();
  const request = previous
    .catch(() => {})
    .then(async () => {
      if (generation !== storageGeneration) return;

      try {
        await AsyncStorage.setItem(
          preferencesKey(userId),
          JSON.stringify(normalized),
        );

        // Si hubo logout/401 mientras se escribía, no dejar la clave atrás.
        if (generation !== storageGeneration) {
          await AsyncStorage.removeItem(preferencesKey(userId)).catch(
            () => {},
          );
        }
      } catch {
        // La persistencia es una optimización; el estado en memoria manda.
      }
    });

  preferenceWrites.set(userId, request);
  request
    .then(
      () => {
        if (preferenceWrites.get(userId) === request) {
          preferenceWrites.delete(userId);
        }
      },
      () => {
        if (preferenceWrites.get(userId) === request) {
          preferenceWrites.delete(userId);
        }
      },
    )
    .catch(() => {});

  return request;
};

interface CachedConversations {
  chats: ChatSession[];
  storedAt: number;
}

const conversationsCache = new Map<string, CachedConversations>();

const conversationsCacheKey = (userId: string, activeRole: UserRole) =>
  `${userId}:${activeRole}`;

export const readConversationCache = (
  userId?: string | null,
  activeRole?: UserRole,
): CachedConversations | null => {
  if (!userId || !activeRole) return null;

  const cached = conversationsCache.get(
    conversationsCacheKey(userId, activeRole),
  );
  if (!cached) return null;

  return { chats: [...cached.chats], storedAt: cached.storedAt };
};

export const isConversationCacheFresh = (cached: CachedConversations) =>
  Date.now() - cached.storedAt < CHAT_CONVERSATIONS_TTL_MS;

export const writeConversationCache = (
  userId: string,
  activeRole: UserRole,
  chats: ChatSession[],
  storedAt = Date.now(),
): void => {
  conversationsCache.set(conversationsCacheKey(userId, activeRole), {
    chats: [...chats],
    storedAt,
  });
};

export const notifyConversationActivity = (
  payload: ChatConversationActivityPayload,
): void => {
  DeviceEventEmitter.emit(CHAT_CONVERSATION_ACTIVITY_EVENT, payload);
};

/**
 * Limpia preferencias y cachés de chat. Se usa en logout/401 para no filtrar
 * datos entre sesiones. Si se recibe el usuario, también borra sus claves
 * viejas de Keychain.
 */
export const clearChatStorage = async (
  userId?: string | null,
): Promise<void> => {
  storageGeneration += 1;
  memoryPreferences.clear();
  loadingPreferences.clear();
  preferenceWrites.clear();
  conversationsCache.clear();

  try {
    const keys = await AsyncStorage.getAllKeys();
    const keysToRemove = keys.filter((key) =>
      key.startsWith(PREFERENCES_PREFIX),
    );
    if (keysToRemove.length > 0) {
      await AsyncStorage.removeMany(keysToRemove);
    }
  } catch {
    // No bloquear logout/401 por un fallo de almacenamiento.
  }

  if (userId) {
    await Promise.allSettled(
      LEGACY_KEYS.map((base) => deleteToken(legacyKeyFor(base, userId))),
    );
  }
};
