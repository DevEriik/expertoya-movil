import * as Notifications from "@/utils/safeNotifications";
import React, { createContext, useContext, useEffect, useState } from "react";
import { DeviceEventEmitter } from "react-native";
import { apiClient, clearApiRuntimeCache } from "../utils/api";
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
} from "../utils/authSession";
import { clearCachedUnreadCount } from "../utils/notificationsBadgeCache";
import {
  registerPushToken,
  resetPushTokenCache,
} from "../utils/pushNotifications";
import { normalizeRole, UserRole } from "../utils/roles";
import { deleteToken, getToken, saveToken } from "../utils/secureStore";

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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadStorageData();
    const sub = DeviceEventEmitter.addListener("onUnauthorized", () => {
      logout();
    });
    return () => sub.remove();
  }, []);

  const loadStorageData = async () => {
    try {
      const storedToken = await getToken("auth_token");

      // Fallback para usuarios que ya tenían la app instalada con el modelo viejo
      const storedUsuario =
        (await getToken("usuario_data")) || (await getToken("user_data"));

      // Dejar la sesión en memoria antes de cualquier request autenticada.
      setAuthToken(storedToken ?? null);

      if (storedToken && storedUsuario) {
        setToken(storedToken);
        const parsed = JSON.parse(storedUsuario);
        setUsuario({ ...parsed, rol: normalizeRole(parsed.rol) });

        apiClient("/api/auth/me")
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.usuarioAutenticado) {
              const fresh = {
                ...parsed,
                ...data.usuarioAutenticado,
                rol: normalizeRole(data.usuarioAutenticado.rol),
              };
              setUsuario(fresh);
              saveToken("usuario_data", JSON.stringify(fresh));
            }
          })
          .catch((err) => {
            console.warn("[AuthContext] No se pudo refrescar perfil en inicio:", err);
          });
      }
    } catch (error) {
      clearAuthToken();
      console.error("Failed to load auth data", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;

    registerPushToken().catch((error) => {
      console.warn("No se pudo registrar el token push:", error);
    });

    let subscription: Notifications.Subscription | null = null;
    try {
      subscription = Notifications.addPushTokenListener(() => {
        registerPushToken({ force: true }).catch((error) => {
          console.warn("No se pudo refrescar el token push:", error);
        });
      });
    } catch {}

    return () => subscription?.remove();
  }, [token]);

  const login = async (newToken: string, newUsuario: Usuario) => {
    const normalizedUsuario = {
      ...newUsuario,
      rol: normalizeRole(newUsuario.rol),
    };
    // Primero memoria: la navegación y los requests posteriores ya pueden
    // autenticarse sin esperar a Keychain.
    setAuthToken(newToken);
    setToken(newToken);
    setUsuario(normalizedUsuario);
    await saveToken("auth_token", newToken);
    await saveToken("usuario_data", JSON.stringify(normalizedUsuario));
  };

  const logout = async () => {
    try {
      const currentToken = getAuthToken();
      if (currentToken) {
        await apiClient("/api/auth/logout", {
          method: "POST",
          useToken: true,
        });
      }
    } catch (e) {
      console.log("Error al desloguear del backend", e);
    } finally {
      clearAuthToken();
      setToken(null);
      setUsuario(null);
      await clearApiRuntimeCache();
      clearCachedUnreadCount();
      await deleteToken("auth_token");
      await deleteToken("usuario_data");
      await deleteToken("user_data");
      resetPushTokenCache();
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
      await Notifications.setBadgeCountAsync(0).catch(() => {});
    }
  };

  return (
    <AuthContext.Provider value={{ usuario, token, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
