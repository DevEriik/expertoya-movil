import { SkeletonChips } from "@/components/skeletons/ScreenSkeletons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "@/navigation/routerCompat";

interface ResultadosIAProps {
  oficios: string[];
  isLoading: boolean;
}

export function ResultadosIA({ oficios, isLoading }: ResultadosIAProps) {
  const colors = useTheme();
  const { isDarkMode, highContrast } = useAccessibility();
  const router = useRouter();

  if (isLoading) {
    return (
      <View style={{ marginTop: 24, width: "100%" }}>
        <Text
          numberOfLines={1}
          style={{
            color: colors.textSecondary,
            marginBottom: 10,
            textAlign: "center",
          }}
        >
          Analizando tu consulta...
        </Text>
        <SkeletonChips
          colors={colors}
          isDark={isDarkMode}
          highContrast={highContrast}
          rows={4}
          style={{ alignItems: "center" }}
        />
      </View>
    );
  }

  if (oficios.length === 0) return null;

  return (
    <View style={{ marginTop: 24, width: "100%", alignItems: "center" }}>
      <Text style={{ color: colors.text, marginBottom: 8, fontWeight: "bold" }}>
        Sugerencias de la IA:
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 8,
        }}
      >
        {oficios.map((oficio, index) => (
          <TouchableOpacity
            key={index}
            activeOpacity={0.8}
            onPress={() =>
              router.push({
                pathname: "/(tabs)/search",
                params: { oficio },
              })
            }
            style={{
              backgroundColor: colors.secondary,
              paddingVertical: 8,
              paddingHorizontal: 16,
              borderRadius: 20,
            }}
          >
            <Text
              style={{
                color: isDarkMode ? "#121826" : "#FFF",
                fontWeight: "bold",
                fontSize: 14,
              }}
            >
              {oficio}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
