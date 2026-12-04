import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, InteractionManager, View } from 'react-native';
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type LinkingOptions,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { resolveRouteTarget, type Href } from '@/navigation/routerCompat';
import TabNavigator from '@/navigation/TabNavigator';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import {
  GlobalIncomingCallListener,
} from '@/components/GlobalIncomingCallListener';
import { useAccessibility } from '@/context/AccessibilityContext';
import { useAuth } from '@/context/AuthContext';
import { requestLocationPermission } from '@/hooks/useLocation';
import { syncBadgeCount } from '@/utils/badge';
import { getSonidoActivo } from '@/utils/notificationPreferences';
import { resolverRutaNotificacion } from '@/utils/notificationRouting';
import { setupNotificationChannels } from '@/utils/notifications';
import * as Notifications from '@/utils/safeNotifications';
import { getToken, saveToken } from '@/utils/secureStore';

import LoginScreen from '@/app/login';
import OnboardingRoute from '@/app/onboarding';
import AccessibilityScreen from '@/app/accessibility';
import SecurityScreen from '@/app/security';
import ChatDeepLinkScreen from '@/app/chat/[solicitudId]';
import LlamadaDeepLinkScreen from '@/app/llamada/[solicitudId]';
import CallScreen from '@/app/call/[id]';
import PagoSolicitudScreen from '@/app/pagos/[solicitudId]';
import PagoRetornoScreen from '@/app/pago/[status]';

const Stack = createNativeStackNavigator();

function RouteSuspenseFallback() {
  const { isDarkMode } = useAccessibility();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDarkMode ? '#121826' : '#FDFCF4',
      }}
    />
  );
}

// Mantiene estable el componente de cada pantalla mientras su import dinámico
// se resuelve. El fallback usa el fondo del tema para evitar flashes blancos.
function withRouteSuspense(Component: React.ComponentType<any>) {
  function SuspenseScreen(props: any) {
    return (
      <React.Suspense fallback={<RouteSuspenseFallback />}>
        <Component {...props} />
      </React.Suspense>
    );
  }
  SuspenseScreen.displayName = `Suspense(${Component.displayName || Component.name || 'Screen'})`;
  return SuspenseScreen;
}

const RegisterScreen = withRouteSuspense(
  React.lazy(() => import('@/app/register')),
);
const ForgotPasswordScreen = withRouteSuspense(
  React.lazy(() => import('@/app/forgot-password')),
);
const ResetPasswordScreen = withRouteSuspense(
  React.lazy(() => import('@/app/reset-password')),
);
const CreateServiceModal = withRouteSuspense(
  React.lazy(() => import('@/app/create-service')),
);
const AccountDetailsScreen = withRouteSuspense(
  React.lazy(() => import('@/app/account-details')),
);
const EditProfileScreen = withRouteSuspense(
  React.lazy(() => import('@/app/edit-profile')),
);
const NotificationsScreen = withRouteSuspense(
  React.lazy(() => import('@/app/notifications')),
);
const NotificacionesScreen = withRouteSuspense(
  React.lazy(() => import('@/app/notificaciones')),
);
const PaymentsScreen = withRouteSuspense(
  React.lazy(() => import('@/app/payments')),
);
const SolicitudesProfesionalScreen = withRouteSuspense(
  React.lazy(() => import('@/app/solicitudes')),
);
const MisSolicitudesScreen = withRouteSuspense(
  React.lazy(() => import('@/app/mis-solicitudes')),
);
const SolicitudesTrabajoScreen = withRouteSuspense(
  React.lazy(() => import('@/app/solicitudes-trabajo')),
);

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => {
      const sonidoActivo = await getSonidoActivo();
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: sonidoActivo,
        shouldSetBadge: true,
      };
    },
    handleError: (notificationId: string, error: any) => {
      console.warn(`No se pudo mostrar la notificación ${notificationId}:`, error);
    },
  });
} catch (err) {
  console.warn('Notifications handler no disponible en este entorno:', err);
}

const linking: LinkingOptions<any> = {
  prefixes: ['expertoyamovil://'],
  config: {
    screens: {
      '(tabs)': {
        screens: {
          index: '',
          search: 'search',
          chat: 'chat',
          profile: 'profile',
        },
      },
      login: 'login',
      register: 'register',
      'forgot-password': 'forgot-password',
      'reset-password': 'reset-password',
      onboarding: 'onboarding',
      'create-service': 'create-service',
      'account-details': 'account-details',
      'edit-profile': 'edit-profile',
      accessibility: 'accessibility',
      security: 'security',
      notifications: 'notifications',
      notificaciones: 'notificaciones',
      payments: 'payments',
      solicitudes: 'solicitudes',
      'mis-solicitudes': 'mis-solicitudes',
      'solicitudes-trabajo': 'solicitudes-trabajo',
      'chat/[solicitudId]': 'chat/:solicitudId',
      'llamada/[solicitudId]': 'llamada/:solicitudId',
      'call/[id]': 'call/:id',
      'pagos/[solicitudId]': 'pagos/:solicitudId',
      'pago/[status]': 'pago/:status',
    },
  },
};

export const navigationRef = createNavigationContainerRef<any>();

function AuthGate({ currentRouteName }: { currentRouteName?: string }) {
  const { usuario, isLoading } = useAuth();
  const previousUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isLoading || !navigationRef.isReady()) return;

    const currentUserId = usuario?.id ?? null;
    const previousUserId = previousUserIdRef.current;

    // Primer render tras el bootstrap: la ruta inicial ya es la correcta, no
    // hay que resetear y provocar un segundo montaje del navegador.
    if (previousUserId === undefined) {
      previousUserIdRef.current = currentUserId;
      return;
    }

    if (currentUserId === previousUserId) return;
    previousUserIdRef.current = currentUserId;

    // logout o 401: volver al login.
    if (!currentUserId) {
      navigationRef.reset({ index: 0, routes: [{ name: 'login' }] });
      return;
    }

    // login (o sesión recuperada): entrar a tabs.
    if (currentRouteName === 'login') {
      navigationRef.reset({ index: 0, routes: [{ name: '(tabs)' }] });
    }
  }, [usuario, isLoading, currentRouteName]);

  return null;
}

function NotificationDeepLinkHandler() {
  const { usuario, isLoading } = useAuth();

  const [pendiente, setPendiente] = useState<Href | null>(null);
  const procesadasRef = useRef<Set<string>>(new Set());

  const encolar = useCallback(
    (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (procesadasRef.current.has(id)) return;
      procesadasRef.current.add(id);

      const destino = resolverRutaNotificacion(
        response.notification.request.content.data,
        usuario?.rol,
      );

      setPendiente(destino);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    },
    [usuario?.rol],
  );

  useEffect(() => {
    try {
      const subscription =
        Notifications.addNotificationResponseReceivedListener(encolar);
      return () => subscription.remove();
    } catch {
      return () => {};
    }
  }, [encolar]);

  useEffect(() => {
    try {
      Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response) encolar(response);
        })
        .catch(() => {});
    } catch {}
  }, [encolar]);

  useEffect(() => {
    if (isLoading || !usuario) return;

    const task = InteractionManager.runAfterInteractions(() => {
      syncBadgeCount().catch(() => {});
    });

    return () => task.cancel();
  }, [isLoading, usuario]);

  useEffect(() => {
    try {
      const subscription = Notifications.addNotificationReceivedListener(() => {
        setTimeout(() => {
          syncBadgeCount().catch(() => {});
        }, 1000);
      });
      return () => subscription.remove();
    } catch {
      return () => {};
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && usuario) {
        syncBadgeCount().catch(() => {});
      }
    });
    return () => subscription.remove();
  }, [usuario]);

  useEffect(() => {
    if (isLoading || !usuario || !pendiente) return;
    const destino = pendiente;
    setPendiente(null);

    setTimeout(() => {
      if (navigationRef.isReady()) {
        const { name, params } = resolveRouteTarget(destino);
        navigationRef.navigate(name, params);
      }
    }, 300);
  }, [isLoading, usuario, pendiente]);

  return null;
}

export default function RootNavigator() {
  const { isDarkMode, isLoading: isAccessibilityLoading } = useAccessibility();
  const { usuario, isLoading: isAuthLoading } = useAuth();
  const [currentRouteName, setCurrentRouteName] = useState<string | undefined>(
    undefined,
  );
  const initialRouteNameRef = useRef<'login' | '(tabs)' | null>(null);
  const bootstrapReady = !isAuthLoading && !isAccessibilityLoading;

  useEffect(() => {
    if (!bootstrapReady) return;

    const task = InteractionManager.runAfterInteractions(() => {
      const pedirPermisoUbicacionInicial = async () => {
        try {
          const yaSolicitado = await getToken('location_permission_requested');
          if (!yaSolicitado) {
            await requestLocationPermission();
            await saveToken('location_permission_requested', 'true');
          }
        } catch (err) {
          console.warn('No se pudo solicitar permiso de ubicación en inicio:', err);
        }
      };
      void pedirPermisoUbicacionInicial();
    });

    return () => task.cancel();
  }, [bootstrapReady]);

  useEffect(() => {
    if (!bootstrapReady) return;

    const task = InteractionManager.runAfterInteractions(() => {
      setupNotificationChannels().catch((error) => {
        console.warn('No se pudieron configurar los canales de notificación:', error);
      });
    });

    return () => task.cancel();
  }, [bootstrapReady]);

  if (!bootstrapReady) {
    // Mantener el splash nativo hasta terminar sesión y accesibilidad.
    return null;
  }

  // Calcular la ruta inicial una sola vez, después del bootstrap.
  const initialRouteName =
    initialRouteNameRef.current ?? (usuario ? '(tabs)' : 'login');
  if (initialRouteNameRef.current === null) {
    initialRouteNameRef.current = initialRouteName;
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={isDarkMode ? DarkTheme : DefaultTheme}
      linking={linking}
      onReady={() => setCurrentRouteName(navigationRef.getCurrentRoute()?.name)}
      onStateChange={() =>
        setCurrentRouteName(navigationRef.getCurrentRoute()?.name)
      }
    >
      <AnimatedSplashOverlay />
      <AuthGate currentRouteName={currentRouteName} />
      <NotificationDeepLinkHandler />
      <GlobalIncomingCallListener
        currentRouteName={currentRouteName}
        onAcceptCall={({ solicitudId, roomUrl, otherName, otherAvatar, role }) => {
          if (navigationRef.isReady()) {
            navigationRef.navigate('call/[id]', {
              id: solicitudId,
              roomUrl: encodeURIComponent(roomUrl),
              otherName: otherName || '',
              otherAvatar: otherAvatar || '',
              role,
            });
          }
        }}
      />
      <Stack.Navigator
        initialRouteName={initialRouteName}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="login" component={LoginScreen} />
        <Stack.Screen name="register" component={RegisterScreen} />
        <Stack.Screen name="forgot-password" component={ForgotPasswordScreen} />
        <Stack.Screen name="reset-password" component={ResetPasswordScreen} />
        <Stack.Screen name="(tabs)" component={TabNavigator} />

        <Stack.Screen
          name="create-service"
          component={CreateServiceModal}
          options={{ presentation: 'transparentModal', title: 'Crear Servicio' }}
        />
        <Stack.Screen name="account-details" component={AccountDetailsScreen} />
        <Stack.Screen name="edit-profile" component={EditProfileScreen} />
        <Stack.Screen name="onboarding" component={OnboardingRoute} />
        <Stack.Screen
          name="accessibility"
          component={AccessibilityScreen}
          options={{ animation: 'slide_from_right' }}
        />
        <Stack.Screen name="security" component={SecurityScreen} />
        <Stack.Screen name="notifications" component={NotificationsScreen} />
        <Stack.Screen name="notificaciones" component={NotificacionesScreen} />
        <Stack.Screen name="payments" component={PaymentsScreen} />
        <Stack.Screen name="solicitudes" component={SolicitudesProfesionalScreen} />
        <Stack.Screen name="mis-solicitudes" component={MisSolicitudesScreen} />
        <Stack.Screen name="solicitudes-trabajo" component={SolicitudesTrabajoScreen} />
        <Stack.Screen name="chat/[solicitudId]" component={ChatDeepLinkScreen} />
        <Stack.Screen name="llamada/[solicitudId]" component={LlamadaDeepLinkScreen} />
        <Stack.Screen
          name="call/[id]"
          component={CallScreen}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen name="pagos/[solicitudId]" component={PagoSolicitudScreen} />
        <Stack.Screen name="pago/[status]" component={PagoRetornoScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
