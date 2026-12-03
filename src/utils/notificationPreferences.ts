import { getToken, saveToken } from "./secureStore";

const SONIDO_KEY = "notificaciones_sonido_activo";
const PREFS_KEY = "notificaciones_preferencias_canales";

export interface NotificationChannelPreferences {
  newRequests: boolean;
  quotesReceived: boolean;
  jobStatus: boolean;
  messages: boolean;
  escrowAlerts: boolean;
  marketing: boolean;
}

export const DEFAULT_CHANNEL_PREFERENCES: NotificationChannelPreferences = {
  newRequests: true,
  quotesReceived: true,
  jobStatus: true,
  messages: true,
  escrowAlerts: true,
  marketing: false,
};

export async function getSonidoActivo(): Promise<boolean> {
  const stored = await getToken(SONIDO_KEY);
  return stored === null ? true : stored === "true";
}

export async function setSonidoActivo(activo: boolean): Promise<void> {
  await saveToken(SONIDO_KEY, activo ? "true" : "false");
}

export async function getNotificationChannelPreferences(): Promise<NotificationChannelPreferences> {
  try {
    const raw = await getToken(PREFS_KEY);
    if (!raw) return DEFAULT_CHANNEL_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<NotificationChannelPreferences>;
    return {
      ...DEFAULT_CHANNEL_PREFERENCES,
      ...parsed,
    };
  } catch {
    return DEFAULT_CHANNEL_PREFERENCES;
  }
}

export async function saveNotificationChannelPreferences(
  prefs: NotificationChannelPreferences,
): Promise<void> {
  await saveToken(PREFS_KEY, JSON.stringify(prefs));
}
