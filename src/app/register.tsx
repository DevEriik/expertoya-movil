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
import { useTheme } from '@/hooks/use-theme';
import { useAccessibility } from '@/context/AccessibilityContext';
import { Ionicons } from '@/components/ui/VectorIcons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { apiClient } from '@/utils/api';
import { Logo } from '@/components/Logo';
import { AnimatedAlertBanner } from '@/components/auth/AnimatedAlertBanner';
import { PasswordStrengthChecklist } from '@/components/auth/PasswordStrengthChecklist';
import {
  AUTH_FONT_FAMILY,
  evaluateBirthDate,
  evaluatePassword,
  isValidEmail,
} from '@/utils/passwordValidation';

export default function RegisterScreen() {
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();

  const router = useRouter();

  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [banner, setBanner] = useState<{
    variant: 'error' | 'success';
    title: string;
    message: string;
  } | null>(null);

  const passwordEvaluation = evaluatePassword(password);
  const hasEmailInput = email.trim().length > 0;
  const emailValid = isValidEmail(email);
  const showEmailError = hasEmailInput && !emailValid;
  const birthDateEval = evaluateBirthDate(fechaNacimiento);
  const showBirthDateError = birthDateEval.hasDate && !birthDateEval.isValid;
  const isFormComplete =
    Boolean(nombre.trim()) &&
    Boolean(apellido.trim()) &&
    emailValid &&
    birthDateEval.isValid &&
    passwordEvaluation.isStrong;

  const clearBanner = () => {
    if (banner?.variant === 'error') {
      setBanner(null);
    }
  };

  const handleRegister = async () => {
    if (!nombre.trim() || !apellido.trim() || !email.trim() || !password.trim()) {
      setBanner({
        variant: 'error',
        title: 'Campos requeridos',
        message: 'Por favor completá todos los campos obligatorios.',
      });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setBanner({
        variant: 'error',
        title: 'Correo inválido',
        message: 'Por favor ingresá un correo electrónico válido.',
      });
      return;
    }

    if (!fechaNacimiento) {
      setBanner({
        variant: 'error',
        title: 'Fecha requerida',
        message: 'Debés ingresar tu fecha de nacimiento (mayor de 18 años).',
      });
      return;
    }

    const hoy = new Date();
    let age = hoy.getFullYear() - fechaNacimiento.getFullYear();
    const monthDiff = hoy.getMonth() - fechaNacimiento.getMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && hoy.getDate() < fechaNacimiento.getDate())
    ) {
      age--;
    }

    if (age < 18) {
      setBanner({
        variant: 'error',
        title: 'Registro no permitido',
        message: 'Debés ser mayor de 18 años para registrarte en ExpertoYa.',
      });
      return;
    }

    if (!passwordEvaluation.isStrong) {
      setBanner({
        variant: 'error',
        title: 'Contraseña débil',
        message:
          'Tu contraseña debe tener al menos 8 caracteres, una letra mayúscula y un número.',
      });
      return;
    }

    setBanner(null);
    setIsLoading(true);

    try {
      const response = await apiClient('/api/auth/register', {
        method: 'POST',
        useToken: false,
        body: JSON.stringify({
          nombre: nombre.trim(),
          apellido: apellido.trim(),
          email: email.trim().toLowerCase(),
          password,
          fecha_nacimiento: fechaNacimiento.toISOString(),
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setBanner({
          variant: 'success',
          title: '¡Registro exitoso!',
          message:
            'Te enviamos un correo de bienvenida. Redirigiendo al inicio de sesión...',
        });
        setTimeout(() => {
          router.replace('/login');
        }, 1600);
      } else {
        setBanner({
          variant: 'error',
          title: 'No se pudo crear la cuenta',
          message: data.error || 'Revisá tus datos e intentá nuevamente.',
        });
      }
    } catch (error) {
      console.error('Register error:', error);
      setBanner({
        variant: 'error',
        title: 'Error de conexión',
        message: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(Platform.OS === 'ios');
    if (selectedDate) {
      setFechaNacimiento(selectedDate);
      clearBanner();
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
              Crear Cuenta
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Registrate como cliente para empezar a contratar a los mejores
              profesionales.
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
            <View style={styles.row}>
              <View
                style={[
                  styles.inputContainer,
                  styles.halfInput,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.backgroundSelected,
                  },
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={20}
                  color={colors.textSecondary}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="Nombre"
                  value={nombre}
                  onChangeText={(text) => {
                    setNombre(text);
                    clearBanner();
                  }}
                  placeholderTextColor={colors.textSecondary}
                />
              </View>
              <View
                style={[
                  styles.inputContainer,
                  styles.halfInput,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.backgroundSelected,
                  },
                ]}
              >
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="Apellido"
                  value={apellido}
                  onChangeText={(text) => {
                    setApellido(text);
                    clearBanner();
                  }}
                  placeholderTextColor={colors.textSecondary}
                />
              </View>
            </View>

            <View
              style={[
                styles.inputContainer,
                showEmailError && styles.inputContainerWithHelper,
                {
                  backgroundColor: colors.background,
                  borderColor: hasEmailInput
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
                  hasEmailInput
                    ? emailValid
                      ? colors.secondary
                      : colors.danger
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
                  clearBanner();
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

            {Platform.OS === 'web' ? (
              <>
                <View
                  style={[
                    styles.inputContainer,
                    showBirthDateError && styles.inputContainerWithHelper,
                    {
                      backgroundColor: colors.background,
                      borderColor: birthDateEval.hasDate
                        ? birthDateEval.isValid
                          ? colors.secondary
                          : colors.danger
                        : colors.backgroundSelected,
                    },
                  ]}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={20}
                    color={
                      birthDateEval.hasDate
                        ? birthDateEval.isValid
                          ? colors.secondary
                          : colors.danger
                        : colors.textSecondary
                    }
                    style={styles.inputIcon}
                  />
                  {React.createElement('input', {
                    type: 'date',
                    value: fechaNacimiento
                      ? fechaNacimiento.toISOString().split('T')[0]
                      : '',
                    max: new Date().toISOString().split('T')[0],
                    onChange: (e: any) => {
                      const val = e?.target?.value;
                      if (val) {
                        const [y, m, d] = val.split('-').map(Number);
                        setFechaNacimiento(new Date(y, m - 1, d));
                        clearBanner();
                      } else {
                        setFechaNacimiento(null);
                      }
                    },
                    style: {
                      flex: 1,
                      minWidth: 0,
                      height: '100%',
                      border: 'none',
                      outline: 'none',
                      backgroundColor: 'transparent',
                      color: fechaNacimiento ? colors.text : colors.textSecondary,
                      fontFamily: AUTH_FONT_FAMILY,
                      fontSize: 15,
                    },
                  })}
                  {birthDateEval.hasDate ? (
                    <Ionicons
                      name={
                        birthDateEval.isValid ? 'checkmark-circle' : 'alert-circle'
                      }
                      size={20}
                      color={
                        birthDateEval.isValid ? colors.secondary : colors.danger
                      }
                      style={{ marginLeft: 8 }}
                    />
                  ) : null}
                </View>
                {showBirthDateError && birthDateEval.errorMessage ? (
                  <Text
                    style={[styles.helperErrorText, { color: colors.danger }]}
                  >
                    {birthDateEval.errorMessage}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={[
                    styles.inputContainer,
                    showBirthDateError && styles.inputContainerWithHelper,
                    {
                      backgroundColor: colors.background,
                      borderColor: birthDateEval.hasDate
                        ? birthDateEval.isValid
                          ? colors.secondary
                          : colors.danger
                        : colors.backgroundSelected,
                    },
                  ]}
                  onPress={() => setShowDatePicker(true)}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={20}
                    color={
                      birthDateEval.hasDate
                        ? birthDateEval.isValid
                          ? colors.secondary
                          : colors.danger
                        : colors.textSecondary
                    }
                    style={styles.inputIcon}
                  />
                  <Text
                    style={[
                      styles.input,
                      {
                        lineHeight: 54,
                        color: fechaNacimiento
                          ? colors.text
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {fechaNacimiento
                      ? fechaNacimiento.toLocaleDateString()
                      : 'Fecha de nacimiento (Mayor de 18)'}
                  </Text>
                  {birthDateEval.hasDate ? (
                    <Ionicons
                      name={
                        birthDateEval.isValid ? 'checkmark-circle' : 'alert-circle'
                      }
                      size={20}
                      color={
                        birthDateEval.isValid ? colors.secondary : colors.danger
                      }
                    />
                  ) : null}
                </TouchableOpacity>
                {showBirthDateError && birthDateEval.errorMessage ? (
                  <Text
                    style={[styles.helperErrorText, { color: colors.danger }]}
                  >
                    {birthDateEval.errorMessage}
                  </Text>
                ) : null}

                {showDatePicker && (
                  <DateTimePicker
                    value={fechaNacimiento || new Date(2005, 0, 1)}
                    mode="date"
                    display="default"
                    onChange={handleDateChange}
                    maximumDate={new Date()}
                  />
                )}
              </>
            )}

            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: colors.background,
                  borderColor:
                    password.length > 0
                      ? passwordEvaluation.isStrong
                        ? colors.secondary
                        : colors.warning
                      : colors.backgroundSelected,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={
                  password.length > 0 && passwordEvaluation.isStrong
                    ? colors.secondary
                    : colors.textSecondary
                }
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Contraseña segura"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  clearBanner();
                }}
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

            <PasswordStrengthChecklist password={password} showMatch={false} />

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: colors.primary, shadowColor: colors.primary },
                (!isFormComplete || isLoading) && styles.buttonDisabled,
              ]}
              onPress={handleRegister}
              disabled={!isFormComplete || isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Registrarse</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              ¿Ya tienes una cuenta?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.push('/login')}>
              <Text style={[styles.footerLink, { color: colors.primary }]}>
                Inicia Sesión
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
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  halfInput: {
    width: '48%',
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
  button: {
    height: 52,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
    marginTop: 2,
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
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 14,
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
