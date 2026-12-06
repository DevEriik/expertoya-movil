import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import type { EscrowItemViewModel } from "@/hooks/useEscrowBalance";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { formatARS, formatFechaCorta } from "./escrowFormat";

type IconName = keyof typeof Ionicons.glyphMap;
type ThemeColors = ReturnType<typeof useTheme>;

interface EstadoConfig {
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  icon: IconName;
}

const getEstadoConfig = (
  item: EscrowItemViewModel,
  colors: ThemeColors,
): EstadoConfig => {
  switch (item.estado) {
    case "ACREDITADO":
      return {
        label: "Acreditado",
        shortLabel: "Acreditado",
        color: colors.success,
        bg: colors.successBg,
        icon: "checkmark-circle-outline",
      };
    case "EN_REVISION":
      return {
        label: "En revisión",
        shortLabel: "En revisión",
        color: colors.danger,
        bg: `${colors.danger}18`,
        icon: "alert-circle-outline",
      };
    default:
      return {
        label: "Pendiente de acreditación",
        shortLabel: "Pendiente",
        color: colors.warning,
        bg: colors.warningBg,
        icon: "time-outline",
      };
  }
};

interface EscrowPaymentRowProps {
  item: EscrowItemViewModel;
  onPress: () => void;
}

export function EscrowPaymentRow({ item, onPress }: EscrowPaymentRowProps) {
  const colors = useTheme();
  const { scaleFont } = useAccessibility();
  const estado = getEstadoConfig(item, colors);
  const fecha = formatFechaCorta(item.fechaLiberacion);

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${item.titulo}. ${item.cliente}. Neto ${formatARS(
        item.neto,
      )}. ${estado.label}.`}
    >
      <View style={[styles.iconBubble, { backgroundColor: colors.infoBg }]}>
        <Ionicons name="briefcase-outline" size={22} color={colors.info} />
      </View>

      <View style={styles.info}>
        <Text
          style={[
            styles.title,
            { color: colors.text, fontSize: scaleFont(15) },
          ]}
          numberOfLines={1}
        >
          {item.titulo}
        </Text>
        <Text
          style={[
            styles.subtitle,
            { color: colors.textSecondary, fontSize: scaleFont(12) },
          ]}
          numberOfLines={1}
        >
          {item.cliente}
          {fecha ? ` · ${fecha}` : ""}
        </Text>
        {(item.bruto > 0 || item.comision > 0) && (
          <Text
            style={[
              styles.breakdown,
              { color: colors.textSecondary, fontSize: scaleFont(11) },
            ]}
            numberOfLines={1}
          >
            Bruto {formatARS(item.bruto)} · Comisión {formatARS(item.comision)}
          </Text>
        )}
      </View>

      <View style={styles.right}>
        <Text
          style={[
            styles.neto,
            { color: colors.text, fontSize: scaleFont(15) },
          ]}
          numberOfLines={1}
        >
          {formatARS(item.neto)}
        </Text>
        <View style={[styles.chip, { backgroundColor: estado.bg }]}>
          <Ionicons name={estado.icon} size={11} color={estado.color} />
          <Text
            style={[
              styles.chipText,
              { color: estado.color, fontSize: scaleFont(10) },
            ]}
            numberOfLines={1}
          >
            {estado.shortLabel}
          </Text>
        </View>
      </View>

      <Ionicons name="chevron-forward" size={18} color={colors.grayIcon} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  iconBubble: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontWeight: "800",
  },
  subtitle: {
    fontWeight: "500",
  },
  breakdown: {
    fontWeight: "500",
    marginTop: 2,
  },
  right: {
    alignItems: "flex-end",
    gap: 4,
    maxWidth: 128,
  },
  neto: {
    fontWeight: "800",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    maxWidth: 128,
  },
  chipText: {
    fontWeight: "700",
  },
});
