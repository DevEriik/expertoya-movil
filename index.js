import 'react-native-gesture-handler';
import { AppRegistry, Platform } from 'react-native';
import notifee, { AndroidCategory, AndroidImportance, EventType } from '@notifee/react-native';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import App from './src/App';
import { name as appName } from './app.json';

if (Platform.OS !== 'web') {
  try {
    setBackgroundMessageHandler(getMessaging(), async (remoteMessage) => {
      // Si FCM ya incluye `notification`, Android la muestra automáticamente en background/killed.
      // Solo creamos notificación local con Notifee cuando llega un mensaje data-only.
      if (remoteMessage?.notification) return;

      const data = remoteMessage?.data || {};
      const title = typeof data.title === 'string' ? data.title : undefined;
      const body = typeof data.body === 'string' ? data.body : undefined;
      if (!title && !body) return;

      const isCall = data.type === 'LLAMADA_ENTRANTE' || data.tipo === 'LLAMADA_ENTRANTE';
      const isCritical = isCall || data.critica === 'true';

      await notifee.displayNotification({
        id: remoteMessage.messageId || String(Date.now()),
        title: title || 'ExpertoYa',
        body: body || '',
        data,
        android: {
          channelId: isCritical ? 'critical' : 'default',
          importance: AndroidImportance.HIGH,
          sound: 'default',
          vibrationPattern: isCritical ? [100, 500, 250, 500] : [100, 250, 250, 250],
          ...(isCall ? { category: AndroidCategory.CALL } : {}),
          pressAction: { id: 'default', launchActivity: 'default' },
        },
      });
    });

    notifee.onBackgroundEvent(async ({ type }) => {
      if (type === EventType.PRESS) {
        // La navegación al abrir desde background/killed se resuelve en RootNavigator
      }
    });
  } catch (err) {
    console.warn('[index.js] No se pudo registrar handler de notificaciones en background:', err);
  }
}

AppRegistry.registerComponent(appName, () => App);
