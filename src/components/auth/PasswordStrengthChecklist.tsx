import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@/components/ui/VectorIcons';
import { useTheme } from '@/hooks/use-theme';
import {
  AUTH_FONT_FAMILY,
  evaluatePassword,
} from '@/utils/passwordValidation';

interface PasswordStrengthChecklistProps {
  password: string;
  confirmPassword?: string;
  showMatch?: boolean;
}

export const PasswordStrengthChecklist: React.FC<
  PasswordStrengthChecklistProps
> = ({ password, confirmPassword, showMatch = false }) => {
  const colors = useTheme();
  const evaluation = evaluatePassword(password, confirmPassword);

  const strengthColor =
    evaluation.strength === 'strong'
      ? colors.secondary
      : evaluation.strength === 'medium'
      ? colors.warning
      : colors.danger;

  const hasInput = password.length > 0;

  return (
    <View
      style={[
        styles.validationBox,
        {
          backgroundColor: colors.background,
          borderColor: colors.backgroundSelected,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.validationHeader, { color: colors.textSecondary }]}>
          Requisitos de seguridad:
        </Text>
        {hasInput ? (
          <View
            style={[
              styles.strengthBadge,
              {
                backgroundColor: strengthColor + '20',
                borderColor: strengthColor + '50',
              },
            ]}
          >
            <Text style={[styles.strengthBadgeText, { color: strengthColor }]}>
              Seguridad: {evaluation.strengthLabel}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.barsRow}>
        {[1, 2, 3].map((step) => {
          const active = hasInput && evaluation.passedCount >= step;
          return (
            <View
              key={step}
              style={[
                styles.strengthBar,
                {
                  backgroundColor: active
                    ? strengthColor
                    : colors.backgroundSelected,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.validationRow}>
        <Ionicons
          name={evaluation.hasMinLength ? 'checkmark-circle' : 'ellipse-outline'}
          size={16}
          color={evaluation.hasMinLength ? colors.secondary : colors.textSecondary}
        />
        <Text
          style={[
            styles.validationText,
            {
              color: evaluation.hasMinLength
                ? colors.secondary
                : colors.textSecondary,
              fontWeight: evaluation.hasMinLength ? '700' : '400',
            },
          ]}
        >
          Mínimo 8 caracteres
        </Text>
      </View>

      <View style={styles.validationRow}>
        <Ionicons
          name={evaluation.hasUppercase ? 'checkmark-circle' : 'ellipse-outline'}
          size={16}
          color={evaluation.hasUppercase ? colors.secondary : colors.textSecondary}
        />
        <Text
          style={[
            styles.validationText,
            {
              color: evaluation.hasUppercase
                ? colors.secondary
                : colors.textSecondary,
              fontWeight: evaluation.hasUppercase ? '700' : '400',
            },
          ]}
        >
          Al menos una letra mayúscula
        </Text>
      </View>

      <View style={styles.validationRow}>
        <Ionicons
          name={evaluation.hasNumber ? 'checkmark-circle' : 'ellipse-outline'}
          size={16}
          color={evaluation.hasNumber ? colors.secondary : colors.textSecondary}
        />
        <Text
          style={[
            styles.validationText,
            {
              color: evaluation.hasNumber
                ? colors.secondary
                : colors.textSecondary,
              fontWeight: evaluation.hasNumber ? '700' : '400',
            },
          ]}
        >
          Al menos un número
        </Text>
      </View>

      {showMatch ? (
        <View style={styles.validationRow}>
          <Ionicons
            name={
              evaluation.passwordsMatch ? 'checkmark-circle' : 'ellipse-outline'
            }
            size={16}
            color={
              evaluation.passwordsMatch ? colors.secondary : colors.textSecondary
            }
          />
          <Text
            style={[
              styles.validationText,
              {
                color: evaluation.passwordsMatch
                  ? colors.secondary
                  : colors.textSecondary,
                fontWeight: evaluation.passwordsMatch ? '700' : '400',
              },
            ]}
          >
            Las contraseñas coinciden
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  validationBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 18,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  validationHeader: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '700',
  },
  strengthBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  strengthBadgeText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '700',
  },
  barsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 4,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 999,
  },
  validationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  validationText: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
  },
});

export default PasswordStrengthChecklist;
