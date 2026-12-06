import React, { useEffect, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  useColorScheme,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { router } from "expo-router";
import { ShieldCheck, Scale, ArrowLeft, Lock } from "lucide-react-native";
import { getAdminSession, type SessionUser } from "@/utils/adminSession";
import { AdminProfessionalsTabMobile } from "@/components/admin/AdminProfessionalsTabMobile";
import { AdminDisputasTabMobile } from "@/components/admin/AdminDisputasTabMobile";

export default function AdminPanelScreen() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";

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
    bg: isDark ? "#121826" : "#FDFCF4",
    surface: isDark ? "#1F2937" : "#FFFFFF",
    textPrimary: isDark ? "#F9FAFB" : "#283593",
    textSecondary: isDark ? "#9CA3AF" : "#4B5563",
    brandOrange: isDark ? "#FFB74D" : "#FF8C00",
    accentTeal: isDark ? "#33EFA5" : "#00BFA5",
    danger: isDark ? "#F87171" : "#EF4444",
    success: isDark ? "#34D399" : "#10B981",
    border: isDark ? "#374151" : "#E5E7EB",
  };

  if (checkingRole) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: palette.bg }]}>
        <ActivityIndicator size="large" color={palette.brandOrange} />
        <Text
          style={[
            styles.helperText,
            {
              color: palette.textSecondary,
              fontFamily: "PlusJakartaSans-Regular",
            },
          ]}
        >
          Verificando permisos de administrador...
        </Text>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: palette.bg }]}>
        <Lock size={38} color={palette.danger} />
        <Text
          style={[
            styles.restrictedTitle,
            {
              color: palette.textPrimary,
              fontFamily: "PlusJakartaSans-Bold",
            },
          ]}
        >
          Acceso restringido
        </Text>
        <Text
          style={[
            styles.restrictedDesc,
            {
              color: palette.textSecondary,
              fontFamily: "PlusJakartaSans-Regular",
            },
          ]}
        >
          Este panel está disponible únicamente para cuentas con rol de
          Administrador.
        </Text>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: palette.brandOrange }]}
          onPress={() => router.back()}
        >
          <Text
            style={[styles.backBtnText, { fontFamily: "PlusJakartaSans-Bold" }]}
          >
            Volver
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Cabecera */}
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
          <ArrowLeft size={22} color={palette.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerTextWrap}>
          <Text
            style={[
              styles.title,
              {
                color: palette.textPrimary,
                fontFamily: "PlusJakartaSans-ExtraBold",
              },
            ]}
          >
            Panel de Administración
          </Text>
          <Text
            style={[
              styles.subtitle,
              {
                color: palette.textSecondary,
                fontFamily: "PlusJakartaSans-Regular",
              },
            ]}
          >
            {adminUser?.nombre
              ? `${adminUser.nombre} (ADMIN)`
              : "Administrador"}{" "}
            · KYC y Disputas
          </Text>
        </View>
      </View>

      {/* Mensaje de estado */}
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
              fontFamily: "PlusJakartaSans-Bold",
              fontSize: 12,
              flex: 1,
            }}
          >
            {feedback.texto}
          </Text>
          <Text
            style={{
              color: palette.textSecondary,
              fontFamily: "PlusJakartaSans-Medium",
              fontSize: 11,
            }}
          >
            Cerrar
          </Text>
        </TouchableOpacity>
      )}

      {/* Pestañas principales */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "professionals"
                  ? palette.brandOrange
                  : palette.surface,
              borderColor: palette.border,
            },
          ]}
          onPress={() => setActiveTab("professionals")}
        >
          <ShieldCheck
            size={18}
            color={
              activeTab === "professionals" ? "#121826" : palette.textPrimary
            }
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color:
                  activeTab === "professionals"
                    ? "#121826"
                    : palette.textPrimary,
                fontFamily: "PlusJakartaSans-Bold",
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
              borderColor: palette.border,
            },
          ]}
          onPress={() => setActiveTab("disputes")}
        >
          <Scale
            size={18}
            color={activeTab === "disputes" ? "#FFFFFF" : palette.textPrimary}
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color:
                  activeTab === "disputes" ? "#FFFFFF" : palette.textPrimary,
                fontFamily: "PlusJakartaSans-Bold",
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
            isDark={isDark}
            token={token}
            onNotify={(tipo, texto) => setFeedback({ tipo, texto })}
          />
        ) : (
          <AdminDisputasTabMobile
            isDark={isDark}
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
  helperText: { fontSize: 13 },
  restrictedTitle: { fontSize: 20 },
  restrictedDesc: { fontSize: 14, textAlign: "center" },
  backBtn: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  backBtnText: { color: "#121826", fontSize: 14 },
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
  title: { fontSize: 18 },
  subtitle: { fontSize: 12, marginTop: 2 },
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
  tabLabel: { fontSize: 14 },
  content: { flex: 1 },
  contentPadding: { padding: 14, paddingBottom: 36 },
});
