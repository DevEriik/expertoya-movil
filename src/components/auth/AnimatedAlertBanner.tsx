import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@/components/ui/VectorIcons';
import { useTheme } from '@/hooks/use-theme';
import { useAccessibility } from '@/context/AccessibilityContext';
import { AUTH_FONT_FAMILY } from '@/utils/passwordValidation';

export type BannerVariant = 'error' | 'success' | 'info' | 'warning';

interface AnimatedAlertBannerProps {
  visible: boolean;
  message: string;
  title?: string;
  variant?: BannerVariant;
  onDismiss?: () => void;
}

export const AnimatedAlertBanner: React.FC<AnimatedAlertBannerProps> = ({
  visible,
  message,
  title,
  variant = 'error',
  onDismiss,
}) => {
  const colors = useTheme();
  const { isDarkMode } = useAccessibility();

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-8)).current;
  const shakeX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible && message) {
      opacity.setValue(0);
      translateY.setValue(-8);
      shakeX.setValue(0);

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          friction: 7,
          tension: 70,
          useNativeDriver: true,
        }),
        ...(variant === 'error'
          ? [
              Animated.sequence([
                Animated.timing(shakeX, { toValue: -6, duration: 55, useNativeDriver: true }),
                Animated.timing(shakeX, { toValue: 6, duration: 55, useNativeDriver: true }),
                Animated.timing(shakeX, { toValue: -4, duration: 50, useNativeDriver: true }),
                Animated.timing(shakeX, { toValue: 0, duration: 50, useNativeDriver: true }),
              ]),
            ]
          : []),
      ]).start();
    } else {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, message, variant, opacity, translateY, shakeX]);

  if (!visible || !message) {
    return null;
  }

  const palette = {
    error: {
      accent: colors.danger,
      bg: isDarkMode ? 'rgba(248, 113, 113, 0.14)' : '#FEF2F2',
      border: isDarkMode ? 'rgba(248, 113, 113, 0.35)' : '#FECACA',
      icon: 'alert-circle' as const,
    },
    success: {
      accent: colors.secondary,
      bg: colors.successBg,
      border: isDarkMode ? 'rgba(51, 239, 165, 0.35)' : '#A7F3D0',
      icon: 'checkmark-circle' as const,
    },
    warning: {
      accent: colors.warning,
      bg: colors.warningBg,
      border: isDarkMode ? 'rgba(251, 191, 36, 0.35)' : '#FDE68A',
      icon: 'warning' as const,
    },
    info: {
      accent: colors.info,
      bg: colors.infoBg,
      border: isDarkMode ? 'rgba(102, 178, 255, 0.35)' : '#BFDBFE',
      icon: 'information-circle' as const,
    },
  }[variant];

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity,
          transform: [{ translateY }, { translateX: shakeX }],
        },
      ]}
    >
      <View style={[styles.iconWrapper, { backgroundColor: palette.accent + '20' }]}>
        <Ionicons name={palette.icon} size={20} color={palette.accent} />
      </View>

      <View style={styles.textWrapper}>
        {title ? (
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        ) : null}
        <Text style={[styles.message, { color: isDarkMode ? colors.text : '#1E293B' }]}>
          {message}
        </Text>
      </View>

      {onDismiss ? (
        <TouchableOpacity
          onPress={onDismiss}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.closeBtn}
          accessibilityLabel="Cerrar mensaje"
        >
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    gap: 12,
  },
  iconWrapper: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textWrapper: {
    flex: 1,
  },
  title: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  message: {
    fontFamily: AUTH_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  closeBtn: {
    padding: 4,
  },
});

export default AnimatedAlertBanner;
