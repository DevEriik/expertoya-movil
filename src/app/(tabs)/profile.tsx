import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useRouter } from "@/navigation/routerCompat";
import { getRoleLabel, isAdmin } from "@/utils/roles";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function SettingsScreen() {
  const router = useRouter();
  const { logout, usuario } = useAuth();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const { isDarkMode: isDark } = useAccessibility();
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutModalVisible(false);
      router.replace("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const admin = isAdmin(usuario?.rol);

  return (
    <ScrollView
      style={[
        styles.container,
        {
          paddingTop: insets.top + 20,
          backgroundColor: colors.background,
        },
      ]}
      contentContainerStyle={{ paddingBottom: 60 }}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: isDark ? "#FFFFFF" : "#1A237E" }]}>
          Ajustes
        </Text>
        <Text
          style={[styles.subtitle, { color: isDark ? "#A0AAB2" : "#7986CB" }]}
        >
          Administra tu cuenta y preferencias.
        </Text>
        {usuario && (
          <View
            style={[
              styles.roleBadge,
              {
                backgroundColor: admin
                  ? colors.primary
                  : colors.backgroundSelected,
              },
            ]}
          >
            <Ionicons
              name={admin ? "shield-checkmark" : "person-outline"}
              size={14}
              color={admin ? "#FFFFFF" : colors.textSecondary}
            />
            <Text
              style={[
                styles.roleBadgeText,
                { color: admin ? "#FFFFFF" : colors.textSecondary },
              ]}
            >
              {getRoleLabel(usuario.rol)}
            </Text>
          </View>
        )}
      </View>

      <View
        style={[styles.card, { backgroundColor: colors.backgroundElement }]}
      >
        {/* Panel de Administración — SOLO si es ADMIN */}
        {admin && (
          <>
            <TouchableOpacity
              style={[
                styles.listItem,
                {
                  backgroundColor: isDark
                    ? "rgba(255, 183, 77, 0.08)"
                    : "rgba(255, 140, 0, 0.06)",
                },
              ]}
              onPress={() => router.push("/admin-panel" as any)}
            >
              <View
                style={[
                  styles.iconContainer,
                  {
                    backgroundColor: isDark
                      ? "rgba(255, 183, 77, 0.18)"
                      : "rgba(255, 140, 0, 0.14)",
                  },
                ]}
              >
                <Ionicons
                  name="shield-checkmark"
                  size={24}
                  color={isDark ? "#FFB74D" : "#FF8C00"}
                />
              </View>
              <View style={styles.itemTextContainer}>
                <Text
                  style={[
                    styles.itemTitle,
                    { color: isDark ? "#FFB74D" : "#FF8C00" },
                  ]}
                >
                  Panel de Administración
                </Text>
                <Text
                  style={[
                    styles.itemSubtitle,
                    { color: isDark ? "#A0AAB2" : "#8A92A6" },
                  ]}
                >
                  Aprobar profesionales y resolver disputas
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={isDark ? "#FFB74D" : "#FF8C00"}
              />
            </TouchableOpacity>

            <View
              style={[
                styles.divider,
                { backgroundColor: isDark ? "#333" : "#F0F0F0" },
              ]}
            />
          </>
        )}

        {/* Account Details */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => router.push("/account-details")}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#003366" : "#E8F0FE" },
            ]}
          >
            <Ionicons
              name="person-outline"
              size={24}
              color={isDark ? "#66B2FF" : "#1A73E8"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              Detalles de la Cuenta
            </Text>
            <Text
              style={[
                styles.itemSubtitle,
                { color: isDark ? "#8A92A6" : "#8A92A6" },
              ]}
            >
              Editar perfil, estado de validación de identidad
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Payment Methods */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => router.push("/payments")}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#003311" : "#E6F4EA" },
            ]}
          >
            <Ionicons
              name="card-outline"
              size={24}
              color={isDark ? "#4CAF50" : "#1E8E3E"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              Métodos de Pago
            </Text>
            <Text
              style={[
                styles.itemSubtitle,
                { color: isDark ? "#8A92A6" : "#8A92A6" },
              ]}
            >
              Configuración de Mercado Pago y Billetera (Pago Escrow)
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Bandeja de notificaciones */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => router.push("/notificaciones")}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#003366" : "#E8F0FE" },
            ]}
          >
            <Ionicons
              name="file-tray-full-outline"
              size={24}
              color={isDark ? "#66B2FF" : "#1A73E8"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              Bandeja de Notificaciones
            </Text>
            <Text style={[styles.itemSubtitle, { color: "#8A92A6" }]}>
              Historial de avisos, mensajes y alertas
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Notifications */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => router.push("/notifications")}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#4D3300" : "#FEF3E0" },
            ]}
          >
            <Ionicons
              name="notifications-outline"
              size={24}
              color={isDark ? "#FFB74D" : "#F29900"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              Notificaciones
            </Text>
            <Text
              style={[
                styles.itemSubtitle,
                { color: isDark ? "#8A92A6" : "#8A92A6" },
              ]}
            >
              Gestionar alertas y actualizaciones de trabajo
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Privacy & Security */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => router.push("/security")}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#003366" : "#E8F0FE" },
            ]}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={24}
              color={isDark ? "#66B2FF" : "#1A73E8"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              Privacidad y Seguridad
            </Text>
            <Text
              style={[
                styles.itemSubtitle,
                { color: isDark ? "#8A92A6" : "#8A92A6" },
              ]}
            >
              Contraseña, 2FA, opciones de datos
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Accessibility Hub */}
        <TouchableOpacity
          style={[
            styles.listItem,
            { backgroundColor: isDark ? "#3A2300" : "#FFF8F0" },
          ]}
          onPress={() => router.push("/accessibility")}
        >
          <View style={[styles.iconContainer, { backgroundColor: "#FF8A00" }]}>
            <Ionicons name="options-outline" size={24} color="#FFF" />
          </View>
          <View style={styles.itemTextContainer}>
            <Text style={[styles.itemTitle, { color: "#FF8A00" }]}>
              Centro de Accesibilidad
            </Text>
            <Text
              style={[
                styles.itemSubtitle,
                { color: isDark ? "#A0AAB2" : "#8A92A6" },
              ]}
            >
              Tamaño de texto, contraste, dictado
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#FF8A00" />
        </TouchableOpacity>

        <View
          style={[
            styles.divider,
            { backgroundColor: isDark ? "#333" : "#F0F0F0" },
          ]}
        />

        {/* Logout */}
        <TouchableOpacity
          style={styles.listItem}
          onPress={() => setLogoutModalVisible(true)}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDark ? "#3D181A" : "#FCE8E6" },
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={24}
              color={isDark ? "#FF6B6B" : "#D93025"}
            />
          </View>
          <View style={styles.itemTextContainer}>
            <Text
              style={[
                styles.itemTitle,
                { color: isDark ? "#FF6B6B" : "#D93025" },
              ]}
            >
              Cerrar Sesión
            </Text>
            <Text style={[styles.itemSubtitle, { color: "#8A92A6" }]}>
              Finalizar sesión en este dispositivo
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={isDark ? "#555" : "#C4C4C4"}
          />
        </TouchableOpacity>
      </View>

      <Text
        style={[styles.versionText, { color: isDark ? "#555" : "#C4C4C4" }]}
      >
        EXPERTOYA! VERSIÓN 1.0.0
      </Text>

      <Modal
        visible={logoutModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !loggingOut && setLogoutModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <View
              style={[
                styles.modalIconBubble,
                { backgroundColor: isDark ? "#3D181A" : "#FCE8E6" },
              ]}
            >
              <Ionicons
                name="log-out-outline"
                size={28}
                color={isDark ? "#FF6B6B" : "#D93025"}
              />
            </View>
            <Text
              style={[
                styles.modalTitle,
                { color: isDark ? "#FFFFFF" : "#1A237E" },
              ]}
            >
              ¿Cerrar sesión?
            </Text>
            <Text style={[styles.modalMessage, { color: "#8A92A6" }]}>
              Tendrás que volver a ingresar con tu correo y contraseña para
              acceder a tu cuenta.
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.backgroundSelected },
                ]}
                onPress={() => setLogoutModalVisible(false)}
                disabled={loggingOut}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.modalCancelText,
                    { color: isDark ? "#FFFFFF" : "#1A237E" },
                  ]}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalConfirmBtn,
                  { backgroundColor: isDark ? "#D93025" : "#D93025" },
                ]}
                onPress={handleLogout}
                disabled={loggingOut}
                activeOpacity={0.8}
              >
                {loggingOut ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmText}>Cerrar Sesión</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    marginBottom: 24,
  },
  title: {
    fontSize: 34,
    fontWeight: "800",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: "500",
  },
  card: {
    borderRadius: 24,
    marginHorizontal: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    overflow: "hidden",
    marginBottom: 32,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  itemTextContainer: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 4,
  },
  itemSubtitle: {
    fontSize: 14,
    fontWeight: "500",
  },
  divider: {
    height: 1,
    marginLeft: 80,
  },
  versionText: {
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1,
  },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    gap: 6,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 6,
  },
  modalIconBubble: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "center",
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 22,
  },
  modalActions: {
    flexDirection: "row",
    width: "100%",
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: "700",
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  modalConfirmText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
});
