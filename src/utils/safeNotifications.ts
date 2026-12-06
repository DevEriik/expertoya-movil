import notifee from "@notifee/react-native";
import { PermissionsAndroid, Platform } from "react-native";
import { getSonidoActivo } from "./notificationPreferences";

const NotifeeImportance: Record<string, number> = (notifee as any)
  ?.AndroidImportance ?? {
  NONE: 0,
  MIN: 1,
  LOW: 2,
  DEFAULT: 3,
  HIGH: 4,
};

const AndroidCategory: Record<string, string> = (notifee as any)
  ?.AndroidCategory ?? {
  CALL: "call",
};

const AuthorizationStatus: Record<string, number> = (notifee as any)
  ?.AuthorizationStatus ?? {
  NOT_DETERMINED: 0,
  DENIED: 1,
  AUTHORIZED: 2,
  PROVISIONAL: 3,
};

const EventType: Record<string, number> = (notifee as any)?.EventType ?? {
  PRESS: 1,
};

export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: -1000,
  NONE: NotifeeImportance.NONE,
  MIN: NotifeeImportance.MIN,
  LOW: NotifeeImportance.LOW,
  DEFAULT: NotifeeImportance.DEFAULT,
  HIGH: NotifeeImportance.HIGH,
  MAX: NotifeeImportance.HIGH,
};

export const IosAuthorizationStatus = {
  NOT_DETERMINED: AuthorizationStatus.NOT_DETERMINED,
  DENIED: AuthorizationStatus.DENIED,
  AUTHORIZED: AuthorizationStatus.AUTHORIZED,
  PROVISIONAL: AuthorizationStatus.PROVISIONAL,
  EPHEMERAL: AuthorizationStatus.AUTHORIZED,
};

export type NotificationPermissionsStatus = {
  status: "granted" | "denied" | "undetermined";
  granted: boolean;
  canAskAgain: boolean;
  ios?: { status: number };
};
export type Subscription = { remove: () => void };
export type NotificationResponse = {
  notification: {
    request: {
      identifier: string;
      content: { data?: Record<string, unknown> };
    };
  };
};
export type Notification = any;
export type NotificationChannel = { id: string; name?: string };

export const setNotificationHandler = (_handler?: any) => {
  // Notifee muestra notificaciones en foreground explícitamente vía displayNotification
};

export const addNotificationResponseReceivedListener = (
  listener: (response: NotificationResponse) => void,
): Subscription => {
  if (Platform.OS === "web") return { remove: () => {} };

  const unsubNotifee = notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS && detail.notification) {
      listener({
        notification: {
          request: {
            identifier: detail.notification.id || String(Date.now()),
            content: { data: detail.notification.data || {} },
          },
        },
      });
    }
  });

  let unsubFcm = () => {};
  try {
    const {
      getMessaging,
      onNotificationOpenedApp,
    } = require("@react-native-firebase/messaging");
    unsubFcm = onNotificationOpenedApp(getMessaging(), (remoteMessage: any) => {
      if (!remoteMessage) return;
      listener({
        notification: {
          request: {
            identifier: remoteMessage.messageId || String(Date.now()),
            content: { data: remoteMessage.data || {} },
          },
        },
      });
    });
  } catch {
    // Firebase messaging no disponible en este entorno
  }

  return {
    remove: () => {
      unsubNotifee();
      unsubFcm();
    },
  };
};

export const getLastNotificationResponseAsync =
  async (): Promise<NotificationResponse | null> => {
    if (Platform.OS === "web") return null;
    try {
      const initial = await notifee.getInitialNotification();
      if (initial?.notification) {
        return {
          notification: {
            request: {
              identifier: initial.notification.id || String(Date.now()),
              content: { data: initial.notification.data || {} },
            },
          },
        };
      }

      const {
        getMessaging,
        getInitialNotification,
      } = require("@react-native-firebase/messaging");
      const fcmInitial = await getInitialNotification(getMessaging());
      if (fcmInitial) {
        return {
          notification: {
            request: {
              identifier: fcmInitial.messageId || String(Date.now()),
              content: { data: fcmInitial.data || {} },
            },
          },
        };
      }

      return null;
    } catch {
      return null;
    }
  };

export const clearLastNotificationResponseAsync = async () => {};

export const addNotificationReceivedListener = (
  listener: (notification: any) => void,
): Subscription => {
  if (Platform.OS === "web") return { remove: () => {} };
  try {
    const {
      getMessaging,
      onMessage,
    } = require("@react-native-firebase/messaging");
    const unsubscribe = onMessage(
      getMessaging(),
      async (remoteMessage: any) => {
        try {
          const data = (remoteMessage?.data || {}) as Record<string, string>;
          const title = remoteMessage?.notification?.title || data.title;
          const body = remoteMessage?.notification?.body || data.body;

          if (title || body) {
            const isCall =
              data.type === "LLAMADA_ENTRANTE" ||
              data.tipo === "LLAMADA_ENTRANTE";
            const isCritical = isCall || data.critica === "true";
            const sonidoActivo = await getSonidoActivo().catch(() => true);
            const androidPayload: Record<string, unknown> = {
              channelId: isCritical ? "critical" : "default",
              importance: isCritical
                ? NotifeeImportance.HIGH
                : NotifeeImportance.HIGH,
              sound: sonidoActivo ? "default" : undefined,
              vibrationPattern: isCritical
                ? [100, 500, 250, 500]
                : [100, 250, 250, 250],
              pressAction: { id: "default", launchActivity: "default" },
            };

            if (isCall && AndroidCategory?.CALL) {
              androidPayload.category = AndroidCategory.CALL;
            }

            await notifee.displayNotification({
              id: remoteMessage?.messageId || String(Date.now()),
              title: title || "ExpertoYa",
              body: body || "",
              data,
              android: androidPayload as any,
            });
          }
        } catch (err) {
          if (__DEV__) {
            console.warn("Error mostrando notificación en primer plano:", err);
          }
        }
        listener(remoteMessage);
      },
    );
    return { remove: unsubscribe };
  } catch {
    return { remove: () => {} };
  }
};

export const addPushTokenListener = (
  listener: (token: { data: string; type: string }) => void,
): Subscription => {
  if (Platform.OS === "web") return { remove: () => {} };
  try {
    const {
      getMessaging,
      onTokenRefresh,
    } = require("@react-native-firebase/messaging");
    const unsubscribe = onTokenRefresh(getMessaging(), (token: string) => {
      listener({ data: token, type: "fcm" });
    });
    return { remove: unsubscribe };
  } catch {
    return { remove: () => {} };
  }
};

export const setBadgeCountAsync = async (count: number): Promise<boolean> => {
  if (Platform.OS === "web") return false;
  try {
    await notifee.setBadgeCount(count);
    return true;
  } catch {
    return false;
  }
};

export const getBadgeCountAsync = async (): Promise<number> => {
  if (Platform.OS === "web") return 0;
  try {
    return await notifee.getBadgeCount();
  } catch {
    return 0;
  }
};

export const dismissAllNotificationsAsync = async () => {
  if (Platform.OS === "web") return;
  await notifee.cancelAllNotifications();
};

export const dismissNotificationAsync = async (id: string) => {
  if (Platform.OS === "web") return;
  await notifee.cancelNotification(id);
};

export const setNotificationChannelAsync = async (
  id: string,
  channel: {
    name: string;
    importance: number;
    vibrationPattern?: number[];
    lightColor?: string;
    sound?: string | null;
    enableVibrate?: boolean;
    showBadge?: boolean;
  },
) => {
  if (Platform.OS !== "android") return null;
  return notifee.createChannel({
    id,
    name: channel.name,
    importance: channel.importance as any,
    vibration: channel.enableVibrate ?? true,
    vibrationPattern: channel.vibrationPattern,
    lights: !!channel.lightColor,
    lightColor: channel.lightColor,
    sound: channel.sound === null ? undefined : channel.sound || "default",
    badge: channel.showBadge ?? true,
  });
};

export const getNotificationChannelsAsync = async (): Promise<
  NotificationChannel[]
> => {
  if (Platform.OS !== "android") return [];
  const channels = await notifee.getChannels();
  return channels.map((c) => ({ id: c.id, name: c.name }));
};

export const getPermissionsAsync =
  async (): Promise<NotificationPermissionsStatus> => {
    if (Platform.OS === "web") {
      return { status: "denied", granted: false, canAskAgain: false };
    }
    if (Platform.OS === "android" && Platform.Version >= 33) {
      const granted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      return {
        status: granted ? "granted" : "undetermined",
        granted,
        canAskAgain: true,
      };
    }
    const settings = await notifee.getNotificationSettings();
    const granted =
      settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
      settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
    return {
      status: granted ? "granted" : "denied",
      granted,
      canAskAgain: settings.authorizationStatus !== AuthorizationStatus.DENIED,
      ios: { status: settings.authorizationStatus },
    };
  };

export const requestPermissionsAsync = async (
  _opts?: any,
): Promise<NotificationPermissionsStatus> => {
  if (Platform.OS === "web") {
    return { status: "denied", granted: false, canAskAgain: false };
  }
  if (Platform.OS === "android" && Platform.Version >= 33) {
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    const granted = res === PermissionsAndroid.RESULTS.GRANTED;
    return {
      status: granted ? "granted" : "denied",
      granted,
      canAskAgain: res !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    };
  }
  const settings = await notifee.requestPermission();
  const granted =
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
  return {
    status: granted ? "granted" : "denied",
    granted,
    canAskAgain: settings.authorizationStatus !== AuthorizationStatus.DENIED,
    ios: { status: settings.authorizationStatus },
  };
};
