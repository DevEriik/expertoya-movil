import { AdminDisputasTabMobile } from "@/components/admin/AdminDisputasTabMobile";
import { AdminProfessionalsTabMobile } from "@/components/admin/AdminProfessionalsTabMobile";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { useRouter } from "@/navigation/routerCompat";
import { getAdminSession, type SessionUser } from "@/utils/adminSession";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export default function AdminPanelScreen() {
  const { isDarkMode: isDark } = useAccessibility();
  const colors = useTheme();
  const router = useRouter();

  const [checkingRole, setCheckingRole] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<SessionUser | null>(null);
  const [activeTab, setActiveTab] = useState<"professionals" | "disputes">(
    "professionals",
  );
  const [feedback, setFeedback] = useState<{
    tipo: "success" | "error";
    texto: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const session = await getAdminSession();
      if (!mounted) return;
      setToken(session.token);
      setAdminUser(session.user);
      setIsAdmin(session.isAdmin);
      setCheckingRole(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const palette = {
    bg: colors.background || (isDark ? "#121826" : "#FDFCF4"),
    surface: colors.backgroundElement || (isDark ? "#1F2937" : "#FFFFFF"),
    textPrimary: isDark ? "#FFFFFF" : "#1A237E",
    textSecondary: colors.textSecondary || (isDark ? "#A0AAB2" : "#64748B"),
    brandOrange: colors.primary || (isDark ? "#FFB74D" : "#FF8A00"),
    accentTeal: isDark ? "#33EFA5" : "#00BFA5",
    danger: isDark ? "#F87171" : "#EF4444",
    success: isDark ? "#34D399" : "#10B981",
    border: isDark ? "#334155" : "#E5E7EB",
  };

  if (checkingRole) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: palette.bg }]}>
        <ActivityIndicator size="large" color={palette.brandOrange} />
        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Verificando permisos de administrador...
        </Text>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: palette.bg }]}>
        <Ionicons name="lock-closed" size={38} color={palette.danger} />
        <Text style={[styles.restrictedTitle, { color: palette.textPrimary }]}>
          Acceso restringido
        </Text>
        <Text style={[styles.restrictedDesc, { color: palette.textSecondary }]}>
          Este panel está disponible únicamente para cuentas con rol de
          Administrador.
        </Text>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: palette.brandOrange }]}
          onPress={() => router.back()}
        >
          <Text style={styles.backBtnText}>Volver</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: palette.surface,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.iconBtn}
          accessibilityLabel="Volver"
        >
          <Ionicons name="arrow-back" size={22} color={palette.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerTextWrap}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            Panel de Administración
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {adminUser?.nombre
              ? `${adminUser.nombre} (ADMIN)`
              : "Administrador"}{" "}
            · KYC y Disputas
          </Text>
        </View>
      </View>

      {feedback && (
        <TouchableOpacity
          onPress={() => setFeedback(null)}
          style={[
            styles.feedbackBanner,
            {
              backgroundColor:
                feedback.tipo === "success"
                  ? isDark
                    ? "#064E3B"
                    : "#ECFDF5"
                  : isDark
                    ? "#7F1D1D"
                    : "#FEF2F2",
              borderColor:
                feedback.tipo === "success" ? palette.success : palette.danger,
            },
          ]}
        >
          <Text
            style={{
              color:
                feedback.tipo === "success" ? palette.success : palette.danger,
              fontWeight: "700",
              fontSize: 12,
              flex: 1,
            }}
          >
            {feedback.texto}
          </Text>
          <Text
            style={{
              color: palette.textSecondary,
              fontWeight: "600",
              fontSize: 11,
            }}
          >
            Cerrar
          </Text>
        </TouchableOpacity>
      )}

      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "professionals"
                  ? palette.brandOrange
                  : palette.surface,
              borderColor:
                activeTab === "professionals"
                  ? palette.brandOrange
                  : palette.border,
            },
          ]}
          onPress={() => setActiveTab("professionals")}
        >
          <Ionicons
            name="shield-checkmark"
            size={18}
            color={
              activeTab === "professionals" ? "#FFFFFF" : palette.textPrimary
            }
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color:
                  activeTab === "professionals"
                    ? "#FFFFFF"
                    : palette.textPrimary,
              },
            ]}
          >
            Profesionales
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "disputes" ? palette.danger : palette.surface,
              borderColor:
                activeTab === "disputes" ? palette.danger : palette.border,
            },
          ]}
          onPress={() => setActiveTab("disputes")}
        >
          <Ionicons
            name="hammer"
            size={18}
            color={activeTab === "disputes" ? "#FFFFFF" : palette.textPrimary}
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color:
                  activeTab === "disputes" ? "#FFFFFF" : palette.textPrimary,
              },
            ]}
          >
            Disputas
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentPadding}
      >
        {activeTab === "professionals" ? (
          <AdminProfessionalsTabMobile
            token={token}
            onNotify={(tipo, texto) => setFeedback({ tipo, texto })}
          />
        ) : (
          <AdminDisputasTabMobile
            token={token}
            onNotify={(tipo, texto) => setFeedback({ tipo, texto })}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  helperText: { fontSize: 13, fontWeight: "500" },
  restrictedTitle: { fontSize: 20, fontWeight: "800" },
  restrictedDesc: { fontSize: 14, textAlign: "center", fontWeight: "500" },
  backBtn: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  backBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  iconBtn: { padding: 6 },
  headerTextWrap: { flex: 1 },
  title: { fontSize: 18, fontWeight: "800" },
  subtitle: { fontSize: 12, marginTop: 2, fontWeight: "500" },
  feedbackBanner: {
    marginHorizontal: 14,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  tabsRow: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 10,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  tabLabel: { fontSize: 14, fontWeight: "700" },
  content: { flex: 1 },
  contentPadding: { padding: 14, paddingBottom: 36 },
});
