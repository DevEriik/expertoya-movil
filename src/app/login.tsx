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
import { useRouter } from '@/navigation/routerCompat';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';
import { useAccessibility } from '@/context/AccessibilityContext';
import { Ionicons } from '@/components/ui/VectorIcons';
import { apiClient } from '@/utils/api';
import { Logo } from '@/components/Logo';
import { AnimatedAlertBanner } from '@/components/auth/AnimatedAlertBanner';
import { AUTH_FONT_FAMILY, isValidEmail } from '@/utils/passwordValidation';

interface BannerState {
  title: string;
  message: string;
  highlightFields?: boolean;
}

export default function LoginScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();

  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorBanner, setErrorBanner] = useState<BannerState | null>(null);

  const clearError = () => {
    if (errorBanner) {
      setErrorBanner(null);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setErrorBanner({
        title: 'Campos requeridos',
        message: 'Por favor ingresá tu correo electrónico y contraseña.',
        highlightFields: true,
      });
      return;
    }

    setErrorBanner(null);
    setIsLoading(true);

    try {
      const response = await apiClient('/api/auth/login', {
        method: 'POST',
        useToken: false,
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          plataforma: 'MOBILE',
        }),
      });

      const data = await response.json();

      if (response.ok) {
        await login(data.token, data.usuario);
        router.replace('/(tabs)');
      } else if (response.status === 401) {
        setErrorBanner({
          title: 'Credenciales incorrectas',
          message:
            'Email o contraseña incorrectos. Revisá tus datos e intentá nuevamente.',
          highlightFields: true,
        });
      } else if (response.status === 403) {
        setErrorBanner({
          title: 'Acceso restringido',
          message:
            data.error ||
            'Tu cuenta no se encuentra habilitada para iniciar sesión.',
        });
      } else {
        setErrorBanner({
          title: 'No se pudo iniciar sesión',
          message:
            data.error ||
            'Ocurrió un problema al verificar tus datos. Intentá nuevamente.',
        });
      }
    } catch (error) {
      console.error('Login error:', error);
      setErrorBanner({
        title: 'Error de conexión',
        message:
          'No se pudo conectar con el servidor. Verificá tu internet e intentá nuevamente.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const hasEmailInput = email.trim().length > 0;
  const emailValid = isValidEmail(email);
  const showEmailError = hasEmailInput && !emailValid;

  const inputBorderColor = errorBanner?.highlightFields
    ? colors.danger
    : colors.backgroundSelected;

  const emailBorderColor = errorBanner?.highlightFields
    ? colors.danger
    : hasEmailInput
    ? emailValid
      ? colors.secondary
      : colors.danger
    : colors.backgroundSelected;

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
            <Text style={[styles.title, { color: colors.text }]}>
              ¡Hola de nuevo!
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Iniciá sesión para contratar o gestionar tus servicios en ExpertoYa.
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
                  borderColor: emailBorderColor,
                },
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={20}
                color={
                  errorBanner?.highlightFields || showEmailError
                    ? colors.danger
                    : hasEmailInput && emailValid
                    ? colors.secondary
                    : colors.textSecondary
                }
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Correo electrónico"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  clearError();
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholderTextColor={colors.textSecondary}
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

            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: colors.background,
                  borderColor: inputBorderColor,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={
                  errorBanner?.highlightFields
                    ? colors.danger
                    : colors.textSecondary
                }
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Contraseña"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  clearError();
                }}
                secureTextEntry={!showPassword}
                placeholderTextColor={colors.textSecondary}
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeIcon}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.forgotPassword}
              onPress={() =>
                router.push({
                  pathname: '/forgot-password',
                  params: { email: email.trim() },
                })
              }
            >
              <Text
                style={[styles.forgotPasswordText, { color: colors.primary }]}
              >
                ¿Olvidaste tu contraseña?
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: colors.primary, shadowColor: colors.primary },
                isLoading && styles.buttonDisabled,
              ]}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Iniciar Sesión</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              ¿No tienes una cuenta?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.push('/register')}>
              <Text style={[styles.footerLink, { color: colors.primary }]}>
                Regístrate gratis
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
  title: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 26,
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
  eyeIcon: {
    padding: 8,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginBottom: 20,
  },
  forgotPasswordText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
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
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
  },
  footerText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 14,
  },
  footerLink: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '700',
  },
});
