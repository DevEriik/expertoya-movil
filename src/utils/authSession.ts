import { getToken } from "./secureStore";

/**
 * Sesión en memoria.
 *
 * El token se guarda en Keychain para persistir la sesión, pero no debe
 * desencriptarse en cada request. AuthContext hidrata este módulo una vez al
 * iniciar y lo mantiene sincronizado con login/logout/401.
 */
let token: string | null = null;
let hydrated = false;
let hydration: Promise<string | null> | null = null;
let sessionVersion = 0;

export function setAuthToken(nextToken: string | null): void {
  token = nextToken;
  hydrated = true;
  sessionVersion += 1;
}

export function clearAuthToken(): void {
  token = null;
  hydrated = true;
  sessionVersion += 1;
}

export function getAuthToken(): string | null {
  return token;
}

/**
 * Fallback de una sola lectura a Keychain para el caso en que algún request
 * se dispare antes de que AuthContext termine de hidratar la sesión.
 * Una vez hidratado, las siguientes llamadas son sincrónicas y no tocan
 * Keychain.
 */
export async function ensureAuthToken(): Promise<string | null> {
  if (hydrated) return token;

  if (!hydration) {
    const versionAtStart = sessionVersion;
    hydration = getToken("auth_token")
      .then((storedToken) => {
        // Si login/logout ocurrió mientras leíamos Keychain, no pisar el
        // valor más reciente.
        if (sessionVersion === versionAtStart) {
          token = storedToken ?? null;
        }
        return token;
      })
      .catch(() => {
        if (sessionVersion === versionAtStart) {
          token = null;
        }
        return token;
      })
      .finally(() => {
        hydrated = true;
        hydration = null;
      });
  }

  return hydration;
}
