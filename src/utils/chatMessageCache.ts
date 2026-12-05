import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MensajeChatModel } from "@/types/chat";

/**
 * Caché local de los últimos mensajes de cada conversación.
 *
 * Permite pintar el chat al instante al abrirlo, mientras se revalida el
 * historial completo contra `/api/chat/:solicitudId/mensajes`. Se aísla por
 * usuario y solicitud para no filtrar datos entre sesiones y se limpia en
 * logout.
 */
const CACHE_PREFIX = "@expertoya:chat-messages:";
export const CHAT_MESSAGE_CACHE_LIMIT = 30;

const cacheKey = (userId: string, solicitudId: string) =>
  `${CACHE_PREFIX}${userId}:${solicitudId}`;

// Espejo síncrono para reabrir un chat dentro de la misma sesión sin pasar por
// AsyncStorage ni mostrar un skeleton innecesario.
const memoryMessages = new Map<string, MensajeChatModel[]>();

export function getCachedChatMessagesSync(
  userId?: string | null,
  solicitudId?: string | null,
): MensajeChatModel[] | null {
  if (!userId || !solicitudId) return null;

  const cached = memoryMessages.get(cacheKey(userId, solicitudId));
  return cached ? [...cached] : null;
}

const isValidMensaje = (value: unknown): value is MensajeChatModel => {
  if (!value || typeof value !== "object") return false;
  const msg = value as MensajeChatModel;
  return typeof msg.id === "string" && typeof msg.contenido === "string";
};

export async function readCachedChatMessages(
  userId?: string | null,
  solicitudId?: string | null,
): Promise<MensajeChatModel[]> {
  if (!userId || !solicitudId) return [];

  const key = cacheKey(userId, solicitudId);
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      memoryMessages.delete(key);
      await AsyncStorage.removeItem(key).catch(() => {});
      return [];
    }

    const mensajes = parsed
      .filter(isValidMensaje)
      .slice(-CHAT_MESSAGE_CACHE_LIMIT);
    memoryMessages.set(key, mensajes);
    return [...mensajes];
  } catch {
    memoryMessages.delete(key);
    await AsyncStorage.removeItem(key).catch(() => {});
    return [];
  }
}

export async function writeCachedChatMessages(
  userId: string | null | undefined,
  solicitudId: string | null | undefined,
  mensajes: MensajeChatModel[],
): Promise<void> {
  if (!userId || !solicitudId) return;

  // No persistimos mensajes optimistas: si la app se cierra antes del ack
  // quedarían duplicados al revalidar el historial.
  const persistibles = mensajes.filter(
    (msg) =>
      msg &&
      typeof msg.id === "string" &&
      !msg.id.startsWith("temp-") &&
      msg.status !== "ENVIANDO",
  );

  if (persistibles.length === 0) return;

  const mensajesPersistibles = persistibles.slice(-CHAT_MESSAGE_CACHE_LIMIT);
  memoryMessages.set(cacheKey(userId, solicitudId), mensajesPersistibles);

  try {
    await AsyncStorage.setItem(
      cacheKey(userId, solicitudId),
      JSON.stringify(mensajesPersistibles),
    );
  } catch {
    // La caché es una optimización: un fallo de storage no debe afectar el chat.
  }
}

export async function clearChatMessageCache(
  userId?: string | null,
): Promise<void> {
  memoryMessages.clear();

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
