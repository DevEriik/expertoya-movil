import React, { useEffect, useRef } from "react";
import {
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
