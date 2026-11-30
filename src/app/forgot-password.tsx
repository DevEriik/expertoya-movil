import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from '@/navigation/routerCompat';
import { useTheme } from '@/hooks/use-theme';
import { useAccessibility } from '@/context/AccessibilityContext';
import { Ionicons } from '@/components/ui/VectorIcons';
import { apiClient } from '@/utils/api';
import { Logo } from '@/components/Logo';
import { AnimatedAlertBanner } from '@/components/auth/AnimatedAlertBanner';
import { AUTH_FONT_FAMILY, isValidEmail } from '@/utils/passwordValidation';

export default function ForgotPasswordScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();

  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();

  const [email, setEmail] = useState(params.email || '');
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const hasEmailInput = email.trim().length > 0;
  const emailValid = isValidEmail(email);
  const showEmailError = hasEmailInput && !emailValid;

  const handleSendRecoveryCode = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setErrorBanner({
        title: 'Correo requerido',
        message: 'Por favor ingresá tu correo electrónico.',
      });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setErrorBanner({
        title: 'Formato inválido',
        message: 'Por favor ingresá un correo electrónico válido.',
      });
      return;
    }

    setErrorBanner(null);
    setIsLoading(true);

    try {
      const response = await apiClient('/api/auth/forgot-password', {
        method: 'POST',
        useToken: false,
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await response.json();

      if (response.ok) {
        router.push({
          pathname: '/reset-password',
          params: { email: trimmedEmail, sent: '1' },
        });
      } else {
        setErrorBanner({
          title: 'No se pudo enviar el código',
          message:
            data.error ||
            'Verificá que el correo esté registrado e intentá nuevamente.',
        });
      }
    } catch (error) {
      console.error('ForgotPassword error:', error);
      setErrorBanner({
        title: 'Error de conexión',
        message:
          'No se pudo conectar con el servidor. Revisá tu conexión a internet.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Brand Logo outside card */}
        <View style={styles.logoContainer}>
          <Logo width={220} height={48} style={{ alignSelf: 'center' }} />
        </View>

        {/* Card Container */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.backgroundElement,
              borderColor: colors.backgroundSelected,
              shadowOpacity: isDark ? 0.35 : 0.08,
            },
          ]}
        >
          <View style={styles.header}>
            <View
              style={[
                styles.badgeIcon,
                { backgroundColor: colors.primary + '18' },
              ]}
            >
              <Ionicons
                name="shield-checkmark-outline"
                size={26}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>
              Recuperar Contraseña
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Te enviaremos un código de 6 dígitos a tu correo para que puedas
              restablecer tu clave sin salir de la app.
            </Text>
          </View>

          <AnimatedAlertBanner
            visible={Boolean(errorBanner)}
            title={errorBanner?.title}
            message={errorBanner?.message || ''}
            variant="error"
            onDismiss={() => setErrorBanner(null)}
          />

          <View style={styles.form}>
            <View
              style={[
                styles.inputContainer,
                showEmailError && styles.inputContainerWithHelper,
                {
                  backgroundColor: colors.background,
                  borderColor: errorBanner
                    ? colors.danger
                    : hasEmailInput
                    ? emailValid
                      ? colors.secondary
                      : colors.danger
                    : colors.backgroundSelected,
                },
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={20}
                color={
                  errorBanner || showEmailError
                    ? colors.danger
                    : hasEmailInput && emailValid
                    ? colors.secondary
                    : colors.textSecondary
                }
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="ejemplo@correo.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (errorBanner) setErrorBanner(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholderTextColor={colors.textSecondary}
                onSubmitEditing={handleSendRecoveryCode}
              />
              {hasEmailInput ? (
                <Ionicons
                  name={emailValid ? 'checkmark-circle' : 'alert-circle'}
                  size={20}
                  color={emailValid ? colors.secondary : colors.danger}
                />
              ) : null}
            </View>
            {showEmailError ? (
              <Text style={[styles.helperErrorText, { color: colors.danger }]}>
                Ingresá un correo electrónico válido (ej. nombre@correo.com)
              </Text>
            ) : null}

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: colors.primary, shadowColor: colors.primary },
                isLoading && styles.buttonDisabled,
              ]}
              onPress={handleSendRecoveryCode}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Enviar Código de 6 Dígitos</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.alreadyHaveCode}
            onPress={() =>
              router.push({
                pathname: '/reset-password',
                params: { email: email.trim().toLowerCase() },
              })
            }
          >
            <Text style={[styles.alreadyHaveCodeText, { color: colors.secondary }]}>
              Ya tengo un código de verificación
            </Text>
          </TouchableOpacity>

          <View style={styles.footer}>
            <TouchableOpacity onPress={() => router.replace('/login')}>
              <Text style={[styles.footerLink, { color: colors.primary }]}>
                Volver al Inicio de Sesión
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  card: {
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: 4,
  },
  header: {
    marginBottom: 20,
    alignItems: 'center',
  },
  badgeIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 25,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  form: {
    marginBottom: 12,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 16,
    paddingHorizontal: 16,
    height: 54,
    overflow: 'hidden',
  },
  inputContainerWithHelper: {
    marginBottom: 6,
  },
  helperErrorText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 14,
    marginLeft: 4,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    fontFamily: AUTH_FONT_FAMILY,
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    height: '100%',
  },
  button: {
    height: 52,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    fontFamily: AUTH_FONT_FAMILY,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  alreadyHaveCode: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  alreadyHaveCodeText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
    marginTop: 6,
  },
  footerLink: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '700',
  },
});
