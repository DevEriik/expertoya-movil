import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface EscrowEmptyStateProps {
  onPressSolicitudes?: () => void;
}

export function EscrowEmptyState({
  onPressSolicitudes,
}: EscrowEmptyStateProps) {
  const colors = useTheme();
  const { scaleFont } = useAccessibility();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={[styles.iconBubble, { backgroundColor: colors.infoBg }]}>
        <Ionicons name="wallet-outline" size={28} color={colors.info} />
      </View>

      <Text
        style={[
          styles.title,
          { color: colors.text, fontSize: scaleFont(16) },
        ]}
      >
        Todavía no tenés pagos liberados
      </Text>
      <Text
        style={[
          styles.body,
          { color: colors.textSecondary, fontSize: scaleFont(13) },
        ]}
      >
        Cuando ambas partes confirmen la finalización del trabajo, el monto
        neto que te corresponde va a aparecer acá.
      </Text>

      {onPressSolicitudes && (
        <TouchableOpacity
          style={[styles.button, { backgroundColor: colors.primary }]}
          onPress={onPressSolicitudes}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Ver solicitudes de trabajo"
        >
          <Ionicons name="list-outline" size={16} color="#FFFFFF" />
          <Text
            style={[
              styles.buttonText,
              { fontSize: scaleFont(13) },
            ]}
          >
            Ver solicitudes de trabajo
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    marginBottom: 24,
  },
  iconBubble: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: {
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },
  body: {
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 300,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 16,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
});
