import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Usuario } from "@/context/AuthContext";

/**
 * Hint rápido de sesión para el arranque.
 *
 * Permite decidir la ruta inicial (`(tabs)` o `login`) sin esperar a
 * desencriptar Keychain. El token real nunca se guarda acá: solo vive en
 * Keychain y en la sesión en memoria.
 */
const SESSION_HINT_KEY = "@expertoya:session-hint";

export interface SessionHint {
  hasSession: boolean;
  usuario: Usuario | null;
  updatedAt: number;
}

export async function getSessionHint(): Promise<SessionHint | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_HINT_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as SessionHint;
    if (!parsed || typeof parsed.hasSession !== "boolean") return null;

    return parsed;
  } catch {
    return null;
  }
}

export async function saveSessionHint(usuario: Usuario): Promise<void> {
  const hint: SessionHint = {
    hasSession: true,
    usuario,
    updatedAt: Date.now(),
  };

  try {
    await AsyncStorage.setItem(SESSION_HINT_KEY, JSON.stringify(hint));
  } catch {
    // El hint es una optimización: si falla, el próximo arranque usa Keychain.
  }
}

export async function clearSessionHint(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // No bloquear logout/401 por un fallo de almacenamiento.
  }
}
