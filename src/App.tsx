import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccessibilityProvider } from '@/context/AccessibilityContext';
import { AlertProvider } from '@/context/AlertContext';
import { AuthProvider } from '@/context/AuthContext';
import { LocationProvider } from '@/context/LocationContext';
import RootNavigator from '@/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <AccessibilityProvider>
        <AlertProvider>
          <AuthProvider>
            <LocationProvider>
              <RootNavigator />
            </LocationProvider>
          </AuthProvider>
        </AlertProvider>
      </AccessibilityProvider>
    </SafeAreaProvider>
  );
}
