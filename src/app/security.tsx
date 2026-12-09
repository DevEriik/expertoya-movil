import { AdminNotice } from "@/components/AdminNotice";
import { AppAlert } from "@/context/AlertContext";
import { SettingsHeader } from "@/components/SettingsHeader";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useRouter } from "@/navigation/routerCompat";
import { apiClient } from "@/utils/api";
import { isAdmin, isCliente, isProfesional } from "@/utils/roles";
import { deleteToken, getToken, saveToken } from "@/utils/secureStore";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

interface SecurityPreferences {
  twoFactor: boolean;
  hideAddress: boolean;
  publicProfile: boolean;
  exactLocation: boolean;
}

const DEFAULT_SECURITY_PREFS: SecurityPreferences = {
  twoFactor: false,
  hideAddress: true,
  publicProfile: true,
  exactLocation: false,
};

const CustomSwitch = ({
  value,
  onValueChange,
  activeColor,
  inactiveColor,
}: any) => {
  const animatedValue = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(animatedValue, {
      toValue: value ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [value]);

  const translateX = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  });
  const backgroundColor = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [inactiveColor, activeColor],
  });

  return (
    <TouchableOpacity activeOpacity={0.8} onPress={() => onValueChange(!value)}>
      <Animated.View
        style={{
          width: 50,
          height: 30,
          borderRadius: 15,
          backgroundColor,
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: "#FFFFFF",
            transform: [{ translateX }],
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.2,
            shadowRadius: 2,
            elevation: 2,
          }}
        />
      </Animated.View>
    </TouchableOpacity>
  );
};

export default function SecurityScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { usuario, logout } = useAuth();

  const prefsKey = `security_prefs${usuario?.id ? `_${usuario.id}` : ""}`;
  const [prefs, setPrefs] = useState<SecurityPreferences>(DEFAULT_SECURITY_PREFS);

  // Modal Cambiar Contraseña
  const [pwdModalVisible, setPwdModalVisible] = useState(false);
  const [pwdStep, setPwdStep] = useState<"request" | "confirm">("request");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdLoading, setPwdLoading] = useState(false);

  // Modal Eliminar Cuenta
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  const admin = isAdmin(usuario?.rol);
  const showClientPrivacy = admin || isCliente(usuario?.rol);
  const showProPrivacy = admin || isProfesional(usuario?.rol);

  useEffect(() => {
    getToken(prefsKey)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<SecurityPreferences>;
        setPrefs({ ...DEFAULT_SECURITY_PREFS, ...parsed });
      })
      .catch(() => {});
  }, [prefsKey]);

  const updatePref = (key: keyof SecurityPreferences, value: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      saveToken(prefsKey, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const openChangePassword = () => {
    setPwdStep("request");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
    setPwdModalVisible(true);
  };

  const handleRequestCode = async () => {
    if (!usuario?.email) {
      AppAlert.alert("Error", "No se encontró el correo de tu cuenta.");
      return;
    }
    setPwdLoading(true);
    try {
      const res = await apiClient("/api/auth/forgot-password", {
        method: "POST",
        useToken: false,
        body: JSON.stringify({ email: usuario.email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (res.ok) {
        setPwdStep("confirm");
      } else {
        AppAlert.alert(
          "No se pudo enviar el código",
          data?.error || "Intentá nuevamente en unos segundos.",
        );
      }
    } catch {
      AppAlert.alert("Error de conexión", "No se pudo conectar con el servidor.");
    } finally {
      setPwdLoading(false);
    }
  };

  const handleConfirmPasswordChange = async () => {
    const cleanCode = resetCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      AppAlert.alert(
        "Código incompleto",
        "Ingresá el código de 6 dígitos que recibiste en tu correo.",
      );
      return;
    }
    if (newPassword.length < 8) {
      AppAlert.alert(
        "Contraseña corta",
        "La nueva contraseña debe tener al menos 8 caracteres.",
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      AppAlert.alert(
        "No coinciden",
        "Las contraseñas ingresadas no coinciden.",
      );
      return;
    }

    setPwdLoading(true);
    try {
      const res = await apiClient("/api/auth/reset-password", {
        method: "POST",
        useToken: false,
        body: JSON.stringify({
          email: usuario?.email?.trim().toLowerCase(),
          code: cleanCode,
          password: newPassword,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setPwdModalVisible(false);
        AppAlert.alert(
          "Contraseña actualizada",
          "Tu clave se actualizó correctamente.",
        );
      } else {
        AppAlert.alert(
          "Error",
          data?.error || "El código es inválido o expiró.",
        );
      }
    } catch {
      AppAlert.alert("Error de conexión", "No se pudo conectar con el servidor.");
    } finally {
      setPwdLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "ELIMINAR") {
      AppAlert.alert(
        "Confirmación requerida",
        'Escribí exactamente "ELIMINAR" para confirmar.',
      );
      return;
    }
    setDeleteLoading(true);
    try {
      await deleteToken(prefsKey);
      await logout();
      setDeleteModalVisible(false);
      router.replace("/login");
    } finally {
      setDeleteLoading(false);
    }
  };

  const FigmaToggle = ({ title, subtitle, value, onValueChange }: any) => (
    <View style={styles.settingRow}>
      <View style={styles.textContainer}>
        <Text style={[styles.settingTitle, { color: colors.text }]}>
          {title}
        </Text>
        <Text style={[styles.settingSubtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
      </View>
      <CustomSwitch
        value={value}
        onValueChange={onValueChange}
        activeColor={colors.primary}
        inactiveColor={colors.backgroundSelected}
      />
    </View>
  );

  const FigmaAction = ({
    title,
    subtitle,
    danger = false,
    onPress,
  }: {
    title: string;
    subtitle?: string;
    danger?: boolean;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      style={styles.settingRow}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.textContainer}>
        <Text
          style={[
            styles.settingTitle,
            { color: danger ? "#FF3B30" : colors.text },
          ]}
        >
          {title}
        </Text>
        {subtitle && (
          <Text
            style={[
              styles.settingSubtitle,
              { color: danger ? "#FF8A8A" : colors.textSecondary },
            ]}
          >
            {subtitle}
          </Text>
        )}
      </View>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={danger ? "#FF8A8A" : colors.textSecondary}
      />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SettingsHeader title="Privacidad y Seguridad" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {admin && (
          <AdminNotice message="Vista de administrador: ves las secciones de cliente y profesional." />
        )}
        <View
          style={[styles.card, { backgroundColor: colors.backgroundElement }]}
        >
          <View style={styles.cardHeader}>
            <Ionicons name="key-outline" size={20} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Acceso a la Cuenta
            </Text>
          </View>
          <FigmaAction
            title="Cambiar Contraseña"
            subtitle="Actualiza tu clave de acceso por correo"
            onPress={openChangePassword}
          />
          <View
            style={[
              styles.divider,
              { backgroundColor: colors.backgroundSelected },
            ]}
          />
          <FigmaToggle
            title="Autenticación en 2 pasos"
            subtitle="Mayor seguridad al iniciar sesión"
            value={prefs.twoFactor}
            onValueChange={(v: boolean) => updatePref("twoFactor", v)}
          />
        </View>

        <View
          style={[styles.card, { backgroundColor: colors.backgroundElement }]}
        >
          <View style={styles.cardHeader}>
            <Ionicons name="eye-outline" size={20} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Privacidad de tus Datos
            </Text>
          </View>

          {showClientPrivacy && (
            <FigmaToggle
              title="Ocultar mi dirección exacta"
              subtitle="Solo se mostrará tu zona hasta confirmar presupuesto"
              value={prefs.hideAddress}
              onValueChange={(v: boolean) => updatePref("hideAddress", v)}
            />
          )}

          {showClientPrivacy && showProPrivacy && (
            <View
              style={[
                styles.divider,
                { backgroundColor: colors.backgroundSelected },
              ]}
            />
          )}

          {showProPrivacy && (
            <>
              <FigmaToggle
                title="Perfil Público"
                subtitle="Permitir que te encuentren en búsquedas"
                value={prefs.publicProfile}
                onValueChange={(v: boolean) => updatePref("publicProfile", v)}
              />
              <View
                style={[
                  styles.divider,
                  { backgroundColor: colors.backgroundSelected },
                ]}
              />
              <FigmaToggle
                title="Mostrar ubicación exacta"
                subtitle="Verán a cuántos metros estás (apagado: solo el barrio)"
                value={prefs.exactLocation}
                onValueChange={(v: boolean) => updatePref("exactLocation", v)}
              />
            </>
          )}
        </View>

        <View
          style={[styles.card, { backgroundColor: colors.backgroundElement }]}
        >
          <View style={styles.cardHeader}>
            <Ionicons name="warning-outline" size={20} color={"#FF3B30"} />
            <Text style={[styles.cardTitle, { color: "#FF3B30" }]}>
              Zona de Peligro
            </Text>
          </View>
          <FigmaAction
            title="Eliminar cuenta permanentemente"
            subtitle="Esta acción no se puede deshacer"
            danger={true}
            onPress={() => {
              setDeleteConfirmText("");
              setDeleteModalVisible(true);
            }}
          />
        </View>
      </ScrollView>

      {/* Modal Cambiar Contraseña */}
      <Modal
        visible={pwdModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPwdModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Cambiar Contraseña
            </Text>
            {pwdStep === "request" ? (
              <>
                <Text
                  style={[styles.modalSub, { color: colors.textSecondary }]}
                >
                  Te enviaremos un código de verificación de 6 dígitos a{" "}
                  <Text style={{ fontWeight: "700", color: colors.text }}>
                    {usuario?.email || "tu correo"}
                  </Text>{" "}
                  para confirmar el cambio.
                </Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={[
                      styles.modalCancelBtn,
                      { backgroundColor: colors.backgroundSelected },
                    ]}
                    onPress={() => setPwdModalVisible(false)}
                    disabled={pwdLoading}
                  >
                    <Text
                      style={[styles.modalCancelText, { color: colors.text }]}
                    >
                      Cancelar
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.modalSaveBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={handleRequestCode}
                    disabled={pwdLoading}
                  >
                    {pwdLoading ? (
                      <ActivityIndicator size="small" color="#FFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>Enviar código</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text
                  style={[styles.modalSub, { color: colors.textSecondary }]}
                >
                  Ingresá el código enviado a {usuario?.email} y tu nueva
                  contraseña (mínimo 8 caracteres).
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.text,
                      backgroundColor: colors.background,
                      borderColor: colors.backgroundSelected,
                    },
                  ]}
                  placeholder="Código de 6 dígitos"
                  placeholderTextColor={colors.textSecondary}
                  value={resetCode}
                  onChangeText={(t) =>
                    setResetCode(t.replace(/\D/g, "").slice(0, 6))
                  }
                  keyboardType="numeric"
                  maxLength={6}
                />
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.text,
                      backgroundColor: colors.background,
                      borderColor: colors.backgroundSelected,
                    },
                  ]}
                  placeholder="Nueva contraseña"
                  placeholderTextColor={colors.textSecondary}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                />
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: colors.text,
                      backgroundColor: colors.background,
                      borderColor: colors.backgroundSelected,
                    },
                  ]}
                  placeholder="Confirmar contraseña"
                  placeholderTextColor={colors.textSecondary}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                />
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={[
                      styles.modalCancelBtn,
                      { backgroundColor: colors.backgroundSelected },
                    ]}
                    onPress={() => setPwdModalVisible(false)}
                    disabled={pwdLoading}
                  >
                    <Text
                      style={[styles.modalCancelText, { color: colors.text }]}
                    >
                      Cancelar
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.modalSaveBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={handleConfirmPasswordChange}
                    disabled={pwdLoading}
                  >
                    {pwdLoading ? (
                      <ActivityIndicator size="small" color="#FFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>Actualizar</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Eliminar Cuenta */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Text style={[styles.modalTitle, { color: "#FF3B30" }]}>
              Eliminar cuenta
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
              Esta acción cerrará tu sesión y eliminará tus preferencias locales
              del dispositivo. Escribí{" "}
              <Text style={{ fontWeight: "800", color: colors.text }}>
                ELIMINAR
              </Text>{" "}
              para continuar.
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: colors.text,
                  backgroundColor: colors.background,
                  borderColor: colors.backgroundSelected,
                },
              ]}
              placeholder='Escribí "ELIMINAR"'
              placeholderTextColor={colors.textSecondary}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.backgroundSelected },
                ]}
                onPress={() => setDeleteModalVisible(false)}
                disabled={deleteLoading}
              >
                <Text style={[styles.modalCancelText, { color: colors.text }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalSaveBtn,
                  {
                    backgroundColor: "#FF3B30",
                    opacity:
                      deleteConfirmText.trim().toUpperCase() === "ELIMINAR"
                        ? 1
                        : 0.5,
                  },
                ]}
                onPress={handleDeleteAccount}
                disabled={deleteLoading}
              >
                {deleteLoading ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Confirmar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: 16 },
  card: {
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 24,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    paddingBottom: 8,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  textContainer: { flex: 1, paddingRight: 16 },
  settingTitle: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  settingSubtitle: { fontSize: 13, fontWeight: "500" },
  divider: { height: 1, marginHorizontal: 16 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  modalCancelText: {
    fontWeight: "700",
    fontSize: 14,
  },
  modalSaveBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  modalSaveText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
});
