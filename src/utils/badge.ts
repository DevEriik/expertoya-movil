import * as Notifications from "@/utils/safeNotifications";
import { apiClient } from "./api";
import {
  clearCachedUnreadCount,
  getCachedUnreadCount,
  setCachedUnreadCount,
} from "./notificationsBadgeCache";

export async function syncBadgeCount(): Promise<void> {
  try {
    // Si la bandeja acaba de cargar, ya conocemos el contador: evitar el
    // request duplicado a /api/notificaciones.
    const cached = getCachedUnreadCount();
    if (cached !== null) {
      await Notifications.setBadgeCountAsync(cached);
      return;
    }

    const res = await apiClient("/api/notificaciones?limit=1");
    if (!res.ok) return;

    const data = await res.json();
    const noLeidas = Number(data?.noLeidas) || 0;
    setCachedUnreadCount(noLeidas);

    await Notifications.setBadgeCountAsync(noLeidas);
  } catch (error) {
    console.warn("No se pudo actualizar el badge:", error);
  }
}

export async function clearBadge(): Promise<void> {
  try {
    setCachedUnreadCount(0);
    await Notifications.setBadgeCountAsync(0);
  } catch (error) {
    console.warn("No se pudo limpiar el badge:", error);
  }
}

/** Se usa en logout/401 para no arrastrar el contador de otra sesión. */
export function resetBadgeCache(): void {
  clearCachedUnreadCount();
}
