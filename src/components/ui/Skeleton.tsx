import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

interface SkeletonPulseProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
}

/**
 * Pulso de opacidad compartido por todos los bloques de un skeleton.
 * Se anima el contenedor y no cada bloque para mantener el costo bajo.
 */
export function SkeletonPulse({
  children,
  style,
  enabled = true,
}: SkeletonPulseProps) {
  const opacity = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (!enabled) {
      opacity.setValue(0.8);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(opacity, {
          toValue: 0.55,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );

    animation.start();

    return () => animation.stop();
  }, [enabled, opacity]);

  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

interface SkeletonBlockProps {
  color: string;
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Bloque base de un skeleton. No anima por sí mismo. */
export function SkeletonBlock({
  color,
  width,
  height = 12,
  borderRadius,
  style,
}: SkeletonBlockProps) {
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: borderRadius ?? height / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

interface SkeletonCircleProps {
  color: string;
  size: number;
  style?: StyleProp<ViewStyle>;
}

/** Bloque circular para avatares, íconos y badges. */
export function SkeletonCircle({ color, size, style }: SkeletonCircleProps) {
  return (
    <SkeletonBlock
      color={color}
      width={size}
      height={size}
      borderRadius={size / 2}
      style={style}
    />
  );
}

interface SkeletonTextProps {
  color: string;
  lines?: number;
  lineHeight?: number;
  gap?: number;
  lastLineWidth?: number | `${number}%`;
  style?: StyleProp<ViewStyle>;
}

/** Varias líneas de texto simulado con la última más corta. */
export function SkeletonText({
  color,
  lines = 3,
  lineHeight = 12,
  gap = 8,
  lastLineWidth = "62%",
  style,
}: SkeletonTextProps) {
  return (
    <View style={[{ gap }, style]}>
      {Array.from({ length: lines }).map((_, index) => (
        <SkeletonBlock
          key={index}
          color={color}
          width={index === lines - 1 ? lastLineWidth : "100%"}
          height={lineHeight}
        />
      ))}
    </View>
  );
}

interface SkeletonCardShellProps {
  children: React.ReactNode;
  backgroundColor: string;
  borderColor: string;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  borderRadius?: number;
}

/** Superficie base de una tarjeta skeleton. */
export function SkeletonCardShell({
  children,
  backgroundColor,
  borderColor,
  style,
  padding = 16,
  borderRadius = 16,
}: SkeletonCardShellProps) {
  return (
    <View
      style={[
        {
          backgroundColor,
          borderColor,
          borderWidth: 1,
          borderRadius,
          padding,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

interface SkeletonInlineProps {
  color: string;
  width?: number | `${number}%`;
  height?: number;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
}

/**
 * Barra shimmer compacta para refrescos no bloqueantes. No reemplaza
 * contenido: se usa en headers o banners mientras los datos siguen visibles.
 */
export function SkeletonInline({
  color,
  width = "100%",
  height = 6,
  style,
  enabled = true,
}: SkeletonInlineProps) {
  return (
    <SkeletonPulse enabled={enabled} style={style}>
      <SkeletonBlock color={color} width={width} height={height} />
    </SkeletonPulse>
  );
}

/** Respeta la preferencia del sistema de reducir movimiento. */
export function useReducedMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        // Si la plataforma no expone la preferencia, se mantiene animado.
      });

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
