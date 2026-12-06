import { Platform } from "react-native";
import { ensureAuthToken, getAuthToken } from "./authSession";
import { isAdmin as checkIsAdmin, getRoleLabel, type UserRole } from "./roles";

export interface SessionUser {
  id?: string;
  email?: string;
  nombre?: string;
  apellido?: string;
  rol?: string;
  role?: string;
}

function decodeRoleFromJwt(jwt: string | null): string | null {
  if (!jwt) return null;
  try {
    const parts = jwt.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload =
      typeof atob === "function"
        ? decodeURIComponent(
            atob(base64)
              .split("")
              .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
              .join(""),
          )
        : null;
    if (!jsonPayload) return null;
    const parsed = JSON.parse(jsonPayload) as Record<string, unknown>;
    return (
      (typeof parsed.rol === "string" && parsed.rol) ||
      (typeof parsed.role === "string" && parsed.role) ||
      null
    );
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<{
  token: string | null;
  user: SessionUser | null;
  role: UserRole;
  roleLabel: string;
  isAdmin: boolean;
}> {
  let token = (await ensureAuthToken()) ?? getAuthToken();
  let user: SessionUser | null = null;
  let roleFromStorage: string | null = null;

  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      if (!token) {
        token = localStorage.getItem("token");
      }
      roleFromStorage = localStorage.getItem("rol");
      const rawUser = localStorage.getItem("user");
      if (rawUser) {
        user = JSON.parse(rawUser) as SessionUser;
      }
    }
  } catch {
    // Ignorar errores de acceso a storage
  }

  const rawRole =
    user?.rol || user?.role || roleFromStorage || decodeRoleFromJwt(token);
  const adminAccess = checkIsAdmin(rawRole);
  const normalizedRole: UserRole = adminAccess ? "ADMIN" : "CLIENTE";

  return {
    token,
    user,
    role: normalizedRole,
    roleLabel: getRoleLabel(normalizedRole),
    isAdmin: adminAccess,
  };
}
