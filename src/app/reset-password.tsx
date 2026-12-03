import React, { useEffect, useState } from 'react';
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
import { PasswordStrengthChecklist } from '@/components/auth/PasswordStrengthChecklist';
import {
  AUTH_FONT_FAMILY,
  evaluatePassword,
} from '@/utils/passwordValidation';

export default function ResetPasswordScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();

  const router = useRouter();
  const params = useLocalSearchParams<{
    token?: string;
    email?: string;
    sent?: string;
  }>();

  const [email, setEmail] = useState(params.email || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(params.sent === '1' ? 45 : 0);

  const [banner, setBanner] = useState<{
    variant: 'error' | 'success' | 'info';
    title: string;
    message: string;
  } | null>(
    params.sent === '1' && params.email
      ? {
          variant: 'info',
          title: 'Código enviado',
          message: `Revisá tu bandeja de entrada o spam en ${params.email} e ingresá el código de 6 dígitos.`,
        }
      : null
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const hasWebToken = Boolean(params.token?.trim());
  const cleanCode = code.replace(/\D/g, '').slice(0, 6);
  const evaluation = evaluatePassword(password, confirmPassword);
  const isCodeValid = hasWebToken || cleanCode.length === 6;
  const isEmailValid = hasWebToken || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const isFormValid =
    isEmailValid &&
    isCodeValid &&
    evaluation.isStrong &&
    evaluation.passwordsMatch;

  const handleResendCode = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setBanner({
        variant: 'error',
        title: 'Correo inválido',
        message: 'Ingresá un correo electrónico válido para reenviar el código.',
      });
      return;
    }

    setIsResending(true);
    setBanner(null);

    try {
      const response = await apiClient('/api/auth/forgot-password', {
        method: 'POST',
        useToken: false,
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await response.json();
      if (response.ok) {
        setResendCooldown(60);
        setBanner({
          variant: 'info',
          title: 'Nuevo código enviado',
          message: `Enviamos un nuevo código de 6 dígitos a ${trimmedEmail}.`,
        });
      } else {
        setBanner({
          variant: 'error',
          title: 'No se pudo reenviar',
          message: data.error || 'Intentá nuevamente en unos segundos.',
        });
      }
    } catch {
      setBanner({
        variant: 'error',
        title: 'Error de conexión',
        message: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setIsResending(false);
    }
  };

  const handleResetPassword = async () => {
    if (!hasWebToken && !isEmailValid) {
      setBanner({
        variant: 'error',
        title: 'Correo requerido',
        message: 'Ingresá el correo electrónico de tu cuenta.',
      });
      return;
    }

    if (!isCodeValid) {
      setBanner({
        variant: 'error',
        title: 'Código incompleto',
        message: 'Ingresá el código numérico de 6 dígitos que recibiste por email.',
      });
      return;
    }

    if (!evaluation.isStrong) {
      setBanner({
        variant: 'error',
        title: 'Contraseña débil',
        message:
          'Tu nueva contraseña debe cumplir con todos los requisitos de seguridad.',
      });
      return;
    }

    if (!evaluation.passwordsMatch) {
      setBanner({
        variant: 'error',
        title: 'Las contraseñas no coinciden',
        message: 'Verificá que ambas contraseñas sean idénticas.',
      });
      return;
    }

    setBanner(null);
    setIsLoading(true);

    try {
      const payload = hasWebToken
        ? { token: params.token?.trim(), password }
        : {
            email: email.trim().toLowerCase(),
            code: cleanCode,
            password,
          };

      const response = await apiClient('/api/auth/reset-password', {
        method: 'POST',
        useToken: false,
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (response.ok) {
        setBanner({
          variant: 'success',
          title: '¡Contraseña actualizada!',
          message:
            'Tu clave ha sido restablecida con éxito. Te estamos llevando al inicio de sesión...',
        });
        setTimeout(() => {
          router.replace('/login');
        }, 1600);
      } else {
        setBanner({
          variant: 'error',
          title: 'No se pudo restablecer',
          message:
            data.error ||
            'El código es incorrecto o ha expirado. Solicitá uno nuevo.',
        });
      }
    } catch (error) {
      console.error('ResetPassword error:', error);
      setBanner({
        variant: 'error',
        title: 'Error de conexión',
        message: 'No se pudo conectar con el servidor.',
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
            <Text style={[styles.title, { color: colors.text }]}>
              Restablecer Contraseña
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Ingresá el código de 6 dígitos que enviamos a tu email y elegí una
              nueva contraseña segura.
            </Text>
          </View>

          <AnimatedAlertBanner
            visible={Boolean(banner)}
            variant={banner?.variant || 'error'}
            title={banner?.title}
            message={banner?.message || ''}
            onDismiss={() => setBanner(null)}
          />

          <View style={styles.form}>
            {!hasWebToken ? (
              <>
                <Text style={[styles.inputLabel, { color: colors.text }]}>
                  Correo electrónico
                </Text>
                <View
                  style={[
                    styles.inputContainer,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.backgroundSelected,
                    },
                  ]}
                >
                  <Ionicons
                    name="mail-outline"
                    size={20}
                    color={colors.textSecondary}
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={[styles.input, { color: colors.text }]}
                    placeholder="ejemplo@correo.com"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>

                <View style={styles.codeHeaderRow}>
                  <Text style={[styles.inputLabel, { color: colors.text }]}>
                    Código de 6 dígitos
                  </Text>
                  <TouchableOpacity
                    onPress={handleResendCode}
                    disabled={isResending || resendCooldown > 0}
                  >
                    <Text
                      style={[
                        styles.resendText,
                        {
                          color:
                            resendCooldown > 0
                              ? colors.textSecondary
                              : colors.primary,
                        },
                      ]}
                    >
                      {isResending
                        ? 'Enviando...'
                        : resendCooldown > 0
                        ? `Reenviar en ${resendCooldown}s`
                        : 'Reenviar código'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.inputContainer,
                    {
                      backgroundColor: colors.background,
                      borderColor:
                        cleanCode.length === 6
                          ? colors.secondary
                          : colors.backgroundSelected,
                    },
                  ]}
                >
                  <Ionicons
                    name="keypad-outline"
                    size={20}
                    color={
                      cleanCode.length === 6
                        ? colors.secondary
                        : colors.textSecondary
                    }
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={[
                      styles.input,
                      styles.otpInput,
                      { color: colors.text },
                    ]}
                    placeholder="000000"
                    value={cleanCode}
                    onChangeText={(text) =>
                      setCode(text.replace(/\D/g, '').slice(0, 6))
                    }
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholderTextColor={colors.textSecondary}
                  />
                  {cleanCode.length === 6 ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={colors.secondary}
                    />
                  ) : null}
                </View>
              </>
            ) : null}

            <Text style={[styles.inputLabel, { color: colors.text }]}>
              Nueva Contraseña
            </Text>
            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.backgroundSelected,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={colors.textSecondary}
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholderTextColor={colors.textSecondary}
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

            <Text style={[styles.inputLabel, { color: colors.text }]}>
              Confirmar Nueva Contraseña
            </Text>
            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.backgroundSelected,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={colors.textSecondary}
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Repite la nueva contraseña"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirmPassword}
                placeholderTextColor={colors.textSecondary}
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                style={styles.eyeIcon}
              >
                <Ionicons
                  name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <PasswordStrengthChecklist
              password={password}
              confirmPassword={confirmPassword}
              showMatch={true}
            />

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: colors.primary, shadowColor: colors.primary },
                (!isFormValid || isLoading) && styles.buttonDisabled,
              ]}
              onPress={handleResetPassword}
              disabled={!isFormValid || isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Actualizar Contraseña</Text>
              )}
            </TouchableOpacity>
          </View>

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
  codeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  resendText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '700',
  },
  inputLabel: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    marginLeft: 2,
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
  otpInput: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 6,
  },
  eyeIcon: {
    padding: 8,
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
    opacity: 0.55,
  },
  buttonText: {
    fontFamily: AUTH_FONT_FAMILY,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
    marginTop: 12,
  },
  footerLink: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '700',
  },
});
