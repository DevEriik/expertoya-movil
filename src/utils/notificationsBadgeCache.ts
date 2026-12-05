/**
 * Último contador de notificaciones no leídas conocido.
 *
 * La bandeja de notificaciones ya recibe `noLeidas` en su respuesta. Guardamos
 * ese valor para que `syncBadgeCount` no tenga que pedir `/notificaciones`
 * otra vez cuando la bandeja acaba de cargar.
 */
const BADGE_TTL_MS = 30_000;

let unreadCount: number | null = null;
let updatedAt = 0;

export function setCachedUnreadCount(count: number): void {
  unreadCount = Math.max(0, Number.isFinite(count) ? count : 0);
  updatedAt = Date.now();
}

export function getCachedUnreadCount(
  maxAgeMs: number = BADGE_TTL_MS,
): number | null {
  if (unreadCount === null) return null;
  if (Date.now() - updatedAt > maxAgeMs) return null;
  return unreadCount;
}

export function clearCachedUnreadCount(): void {
  unreadCount = null;
  updatedAt = 0;
}
