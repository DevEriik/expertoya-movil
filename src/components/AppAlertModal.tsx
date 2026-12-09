import React from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";

export type AppAlertVariant = "success" | "warning" | "danger" | "info";

export interface AppAlertButton {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
}

export interface AppAlertModalProps {
  visible: boolean;
  variant?: AppAlertVariant;
  icon?: string;
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimaryPress: () => void;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  buttons?: AppAlertButton[];
  onClose?: () => void;
}

const VARIANT_CONFIG: Record<
  AppAlertVariant,
  {
    icon: string;
    lightBg: string;
    darkBg: string;
    lightColor: string;
    darkColor: string;
    btnColor: string;
  }
> = {
  success: {
    icon: "checkmark-circle-outline",
    lightBg: "#E6FBF7",
    darkBg: "#0F3D36",
    lightColor: "#00BFA5",
    darkColor: "#33EFA5",
    btnColor: "#00BFA5",
  },
  warning: {
    icon: "warning-outline",
    lightBg: "#FFF3E0",
    darkBg: "#3E2712",
    lightColor: "#FF8C00",
    darkColor: "#FFB74D",
    btnColor: "#FF8C00",
  },
  danger: {
    icon: "alert-circle-outline",
    lightBg: "#FCE8E6",
    darkBg: "#3D181A",
    lightColor: "#D93025",
    darkColor: "#FF6B6B",
    btnColor: "#D93025",
  },
  info: {
    icon: "sparkles-outline",
    lightBg: "#E8EAF6",
    darkBg: "#1E2A4A",
    lightColor: "#283593",
    darkColor: "#93C5FD",
    btnColor: "#283593",
  },
};

export default function AppAlertModal({
  visible,
  variant = "info",
  icon,
  title,
  message,
  primaryLabel = "Aceptar",
  onPrimaryPress,
  secondaryLabel,
  onSecondaryPress,
  buttons,
  onClose,
}: AppAlertModalProps) {
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();

  if (!visible) return null;

  const cfg = VARIANT_CONFIG[variant];
  const handleDismiss = onClose || onSecondaryPress || onPrimaryPress;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <TouchableWithoutFeedback onPress={handleDismiss}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.backgroundElement,
                  borderColor: isDark ? "#374151" : "#F1F5F9",
                },
              ]}
              accessible={true}
              accessibilityRole="alert"
            >
              <View
                style={[
                  styles.iconBubble,
                  { backgroundColor: isDark ? cfg.darkBg : cfg.lightBg },
                ]}
              >
                <Ionicons
                  name={(icon || cfg.icon) as any}
                  size={30}
                  color={isDark ? cfg.darkColor : cfg.lightColor}
                />
              </View>

              <Text
                style={[
                  styles.title,
                  { color: isDark ? "#FFFFFF" : "#1A237E" },
                ]}
              >
                {title}
              </Text>

              <Text
                style={[
                  styles.message,
                  { color: isDark ? "#CBD5E1" : "#64748B" },
                ]}
              >
                {message}
              </Text>

              <View
                style={[
                  styles.actions,
                  buttons && buttons.length > 2 ? styles.actionsVertical : null,
                ]}
              >
                {buttons && buttons.length > 0 ? (
                  buttons.map((btn, idx) => {
                    const isCancel = btn.style === "cancel";
                    const isDestructive = btn.style === "destructive";
                    const btnBg = isCancel
                      ? colors.backgroundSelected
                      : isDestructive
                        ? "#D93025"
                        : cfg.btnColor;

                    return (
                      <TouchableOpacity
                        key={`${btn.text}-${idx}`}
                        style={[
                          buttons.length > 2
                            ? styles.verticalBtn
                            : isCancel
                              ? styles.secondaryBtn
                              : styles.primaryBtn,
                          { backgroundColor: btnBg },
                        ]}
                        onPress={() => {
                          btn.onPress?.();
                          if (!btn.onPress) {
                            handleDismiss();
                          }
                        }}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            isCancel ? styles.secondaryText : styles.primaryText,
                            isCancel
                              ? { color: isDark ? "#FFFFFF" : "#1A237E" }
                              : null,
                          ]}
                        >
                          {btn.text}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                ) : (
                  <>
                    {Boolean(secondaryLabel && onSecondaryPress) && (
                      <TouchableOpacity
                        style={[
                          styles.secondaryBtn,
                          { backgroundColor: colors.backgroundSelected },
                        ]}
                        onPress={onSecondaryPress}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.secondaryText,
                            { color: isDark ? "#FFFFFF" : "#1A237E" },
                          ]}
                        >
                          {secondaryLabel}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: cfg.btnColor },
                      ]}
                      onPress={onPrimaryPress}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.primaryText}>{primaryLabel}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  iconBubble: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    fontFamily: "PlusJakartaSans-Bold",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  message: {
    fontFamily: "PlusJakartaSans-Regular",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 24,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  actionsVertical: {
    flexDirection: "column",
    gap: 10,
  },
  verticalBtn: {
    width: "100%",
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    fontFamily: "PlusJakartaSans-Medium",
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    fontFamily: "PlusJakartaSans-Bold",
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
});
