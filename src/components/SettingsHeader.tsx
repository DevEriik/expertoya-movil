import { Ionicons } from "@/components/ui/VectorIcons";
import { useTheme } from "@/hooks/use-theme";
import { useRouter } from "@/navigation/routerCompat";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface SettingsHeaderProps {
  title: string;
  onBack?: () => void;
}

export function SettingsHeader({ title, onBack }: SettingsHeaderProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/profile");
    }
  };

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: insets.top + 10,
          backgroundColor: colors.backgroundElement,
        },
      ]}
    >
      <TouchableOpacity
        onPress={handleBack}
        style={styles.backButton}
        hitSlop={10}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel="Volver atrás"
        activeOpacity={0.7}
      >
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </TouchableOpacity>

      <Text
        style={[styles.headerTitle, { color: colors.text }]}
        numberOfLines={1}
      >
        {title}
      </Text>

      <View style={styles.rightSpacer} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.05)",
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: -8,
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "700",
  },
  rightSpacer: {
    width: 32,
  },
});
