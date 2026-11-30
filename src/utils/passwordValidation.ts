import { Platform } from 'react-native';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export interface BirthDateEvaluation {
  hasDate: boolean;
  isAdult: boolean;
  isValid: boolean;
  errorMessage: string | null;
}

export function evaluateBirthDate(date: Date | null): BirthDateEvaluation {
  if (!date || isNaN(date.getTime())) {
    return {
      hasDate: false,
      isAdult: false,
      isValid: false,
      errorMessage: null,
    };
  }

  const hoy = new Date();
  if (date > hoy) {
    return {
      hasDate: true,
      isAdult: false,
      isValid: false,
      errorMessage: 'La fecha de nacimiento no puede ser futura.',
    };
  }

  let age = hoy.getFullYear() - date.getFullYear();
  const monthDiff = hoy.getMonth() - date.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && hoy.getDate() < date.getDate())) {
    age--;
  }

  if (age < 18) {
    return {
      hasDate: true,
      isAdult: false,
      isValid: false,
      errorMessage: 'Debés ser mayor de 18 años para registrarte en ExpertoYa.',
    };
  }

  if (age > 120) {
    return {
      hasDate: true,
      isAdult: false,
      isValid: false,
      errorMessage: 'Ingresá una fecha de nacimiento válida.',
    };
  }

  return {
    hasDate: true,
    isAdult: true,
    isValid: true,
    errorMessage: null,
  };
}

export const AUTH_FONT_FAMILY = Platform.select({
  web: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  default: undefined,
});

export interface PasswordEvaluation {
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  passwordsMatch: boolean;
  passedCount: number;
  strength: 'weak' | 'medium' | 'strong';
  strengthLabel: string;
  isStrong: boolean;
}

/**
 * Evaluates password strength using the unified ExpertoYa security criteria:
 * - At least 8 characters
 * - At least 1 uppercase letter
 * - At least 1 number
 */
export function evaluatePassword(
  password: string,
  confirmPassword?: string
): PasswordEvaluation {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordsMatch =
    confirmPassword !== undefined
      ? password.length > 0 && password === confirmPassword
      : true;

  const passedCount = [hasMinLength, hasUppercase, hasNumber].filter(Boolean).length;

  let strength: 'weak' | 'medium' | 'strong' = 'weak';
  let strengthLabel = 'Débil';

  if (passedCount === 3) {
    strength = 'strong';
    strengthLabel = 'Fuerte';
  } else if (passedCount === 2) {
    strength = 'medium';
    strengthLabel = 'Media';
  }

  return {
    hasMinLength,
    hasUppercase,
    hasNumber,
    passwordsMatch,
    passedCount,
    strength,
    strengthLabel,
    isStrong: hasMinLength && hasUppercase && hasNumber,
  };
}
