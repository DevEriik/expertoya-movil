import * as Notifications from "@/utils/safeNotifications";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DeviceEventEmitter, InteractionManager } from "react-native";
import { apiClient, clearApiRuntimeCache } from "../utils/api";
import { clearChatMessageCache } from "../utils/chatMessageCache";
import { clearChatSuggestionsCache } from "../utils/chatSuggestionsCache";
import { clearChatStorage } from "../utils/chatStorage";
import { clearServicesCache } from "../utils/servicesStorage";
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
} from "../utils/authSession";
import { clearCachedUnreadCount } from "../utils/notificationsBadgeCache";
import {
  getCachedPushToken,
  registerPushToken,
  resetPushTokenCache,
} from "../utils/pushNotifications";
import { normalizeRole, UserRole } from "../utils/roles";
import { deleteToken, getToken, saveToken } from "../utils/secureStore";
import {
  clearSessionHint,
  getSessionHint,
  saveSessionHint,
} from "../utils/sessionCache";
import { withTimeout } from "../utils/withTimeout";

export interface Profesional {
  estado_validado: boolean;
  ubicacion_geografica: string | null;
  calificacion_promedio: number;
}

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: UserRole;
  telefono?: string | null;
  profesional?: Profesional | null;
}

interface AuthContextData {
  usuario: Usuario | null;
  token: string | null;
  isLoading: boolean;
  login: (token: string, usuario: Usuario) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

const BOOTSTRAP_TIMEOUT_MS = 2_500;
const BOOTSTRAP_SAFETY_TIMEOUT_MS = 3_000;
const LEGACY_USER_TIMEOUT_MS = 1_000;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const sessionEpochRef = useRef(0);
  const usuarioRef = useRef<Usuario | null>(null);

  useEffect(() => {
    usuarioRef.current = usuario;
  }, [usuario]);

  const refreshProfile = useCallback(async (base: Usuario) => {
    const epoch = sessionEpochRef.current;
    try {
      const res = await apiClient("/api/auth/me");
      if (!res.ok) return;

      const data = await res.json();
      const fresh = data?.usuarioAutenticado;
      if (!fresh || epoch !== sessionEpochRef.current) return;

      const normalized: Usuario = {
        ...base,
        ...fresh,
        rol: normalizeRole(fresh.rol),
      };
      setUsuario(normalized);
      await saveSessionHint(normalized);
    } catch (error) {
      if (__DEV__) {
        console.warn(
          "[AuthContext] No se pudo refrescar perfil en inicio:",
          error,
        );
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let timedOut = false;
    let safetyTimeout: ReturnType<typeof setTimeout> | null = null;

    const finishBootstrap = () => {
      if (active) setIsLoading(false);
    };

    const loadStorageData = async () => {
      try {
        // Token en Keychain y usuario en el hint de AsyncStorage, en paralelo.
        const [storedToken, hint] = await Promise.all([
          withTimeout(getToken("auth_token"), BOOTSTRAP_TIMEOUT_MS, null),
          withTimeout(getSessionHint(), BOOTSTRAP_TIMEOUT_MS, null),
        ]);

        if (!active || timedOut) return;

        // Dejar la sesión en memoria antes de cualquier request autenticada.
        setAuthToken(storedToken ?? null);

        let cachedUsuario = hint?.usuario ?? null;

        // Fallback para instalaciones viejas que guardaban el usuario en Keychain.
        if (storedToken && !cachedUsuario) {
          const [legacyUsuario, legacyUser] = await Promise.all([
            withTimeout(getToken("usuario_data"), LEGACY_USER_TIMEOUT_MS, null),
            withTimeout(getToken("user_data"), LEGACY_USER_TIMEOUT_MS, null),
          ]);

          if (!active || timedOut) return;

          const raw = legacyUsuario || legacyUser;
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              cachedUsuario = {
                ...parsed,
                rol: normalizeRole(parsed.rol),
              } as Usuario;
            } catch {
              cachedUsuario = null;
            }
          }
        }

        if (storedToken && cachedUsuario) {
          const normalized: Usuario = {
            ...cachedUsuario,
            rol: normalizeRole(cachedUsuario.rol),
          };

          setToken(storedToken);
          setUsuario(normalized);

          if (!hint?.usuario) {
            void saveSessionHint(normalized);
          }

          // No bloquea el primer render: refresca perfil en segundo plano.
          void refreshProfile(normalized);
        } else {
          clearAuthToken();
          setToken(null);
          setUsuario(null);
          void clearSessionHint();
        }
      } catch (error) {
        clearAuthToken();
        console.error("Failed to load auth data", error);
      } finally {
        if (safetyTimeout) clearTimeout(safetyTimeout);
        finishBootstrap();
      }
    };

    // Fallback de seguridad: nunca dejar el splash esperando una lectura colgada.
    safetyTimeout = setTimeout(() => {
      if (!active || timedOut) return;
      timedOut = true;
      clearAuthToken();
      setToken(null);
      setUsuario(null);
      console.warn(
        "[AuthContext] El bootstrap de sesión agotó el tiempo; se usa login.",
      );
      finishBootstrap();
    }, BOOTSTRAP_SAFETY_TIMEOUT_MS);

    void loadStorageData();

    const sub = DeviceEventEmitter.addListener("onUnauthorized", () => {
      void logout();
    });
    return () => {
      active = false;
      if (safetyTimeout) clearTimeout(safetyTimeout);
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!token) return;

    let subscription: Notifications.Subscription | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      registerPushToken().catch((error) => {
        if (__DEV__) {
          console.warn("No se pudo registrar el token push:", error);
        }
      });

      try {
        subscription = Notifications.addPushTokenListener(() => {
          registerPushToken({ force: true }).catch((error) => {
            if (__DEV__) {
              console.warn("No se pudo refrescar el token push:", error);
            }
          });
        });
      } catch {}
    });

    return () => {
      task.cancel();
      subscription?.remove();
    };
  }, [token]);

  const login = useCallback(async (newToken: string, newUsuario: Usuario) => {
    sessionEpochRef.current += 1;
    const normalizedUsuario = {
      ...newUsuario,
      rol: normalizeRole(newUsuario.rol),
    };

    // Primero memoria: la navegación y los requests posteriores ya pueden
    // autenticarse sin esperar a Keychain.
    setAuthToken(newToken);
    setToken(newToken);
    setUsuario(normalizedUsuario);

    // Persistencia en paralelo: token solo en Keychain, usuario en el hint.
    await Promise.all([
      saveToken("auth_token", newToken),
      saveSessionHint(normalizedUsuario),
    ]);
  }, []);

  const logout = useCallback(async () => {
    sessionEpochRef.current += 1;
    const loggedUserId = usuarioRef.current?.id ?? null;
    try {
      const currentToken = getAuthToken();
      if (currentToken) {
        const pushToken = getCachedPushToken();
        await apiClient("/api/auth/logout", {
          method: "POST",
          body: pushToken ? JSON.stringify({ pushToken }) : undefined,
          useToken: true,
        });
      }
    } catch (e) {
      if (__DEV__) {
        console.warn("No se pudo desloguear del backend", e);
      }
    } finally {
      clearAuthToken();
      setToken(null);
      setUsuario(null);
      resetPushTokenCache();
      clearCachedUnreadCount();

      // Limpieza en paralelo para acelerar logout/401.
      await Promise.all([
        clearApiRuntimeCache(),
        clearChatMessageCache(),
        clearChatSuggestionsCache(),
        clearChatStorage(loggedUserId),
        clearServicesCache(),
        clearSessionHint(),
        deleteToken("auth_token"),
        deleteToken("usuario_data"),
        deleteToken("user_data"),
        Notifications.dismissAllNotificationsAsync().catch(() => {}),
        Notifications.setBadgeCountAsync(0).catch(() => {}),
      ]);
    }
  }, []);

  const value = useMemo(
    () => ({ usuario, token, isLoading, login, logout }),
    [usuario, token, isLoading, login, logout],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
