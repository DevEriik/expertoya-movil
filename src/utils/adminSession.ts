import { Platform } from "react-native";

export interface SessionUser {
  id?: string;
  email?: string;
  nombre?: string;
  apellido?: string;
  rol?: string;
  role?: string;
}

export async function getAdminSession(): Promise<{
  token: string | null;
  user: SessionUser | null;
  isAdmin: boolean;
}> {
  let token: string | null = null;
  let user: SessionUser | null = null;
  let storedRole: string | null = null;

  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      token = localStorage.getItem("token");
      storedRole = localStorage.getItem("rol");
      const rawUser = localStorage.getItem("user");
      if (rawUser) {
        user = JSON.parse(rawUser) as SessionUser;
      }
    }
  } catch {
    // Ignorar errores de acceso a storage
  }

  // Si usás authSession / secureStore en mobile, podés completar aquí token y user
  const rawRole = (user?.rol || user?.role || storedRole || "").toUpperCase();
  const isAdmin = rawRole === "ADMIN" || rawRole === "ADMINISTRADOR";

  return { token, user, isAdmin };
}
