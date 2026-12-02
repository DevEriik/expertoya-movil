import { AdminNotice } from "@/components/AdminNotice";
import { SettingsHeader } from "@/components/SettingsHeader";
import { Ionicons } from "@/components/ui/VectorIcons";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { useFocusEffect, useRouter } from "@/navigation/routerCompat";
import { apiClient } from "@/utils/api";
import { isAdmin, isCliente, isProfesional } from "@/utils/roles";
import { deleteToken, getToken, saveToken } from "@/utils/secureStore";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

interface BankAccountConfig {
  titular: string;
  banco: string;
  cbu: string;
  alias: string;
}

interface MpAccountConfig {
  aliasOEmail: string;
}

export default function PaymentsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { usuario } = useAuth();

  const admin = isAdmin(usuario?.rol);
  const showProSection = admin || isProfesional(usuario?.rol);
  const showClientSection = admin || isCliente(usuario?.rol);

  const userSuffix = usuario?.id ? `_${usuario.id}` : "";
  const MP_KEY = `payment_mp_config${userSuffix}`;
  const BANK_KEY = `payment_bank_config${userSuffix}`;

  const [escrowLiberado, setEscrowLiberado] = useState<number>(0);
  const [escrowRetenido, setEscrowRetenido] = useState<number>(0);
  const [loadingBalance, setLoadingBalance] = useState<boolean>(false);

  const [mpConfig, setMpConfig] = useState<MpAccountConfig | null>(null);
  const [bankConfig, setBankConfig] = useState<BankAccountConfig | null>(null);

  // Modales
  const [mpModalVisible, setMpModalVisible] = useState(false);
  const [mpInput, setMpInput] = useState("");

  const [bankModalVisible, setBankModalVisible] = useState(false);
  const [bankTitular, setBankTitular] = useState("");
  const [bankNombre, setBankNombre] = useState("");
  const [bankCbu, setBankCbu] = useState("");
  const [bankAlias, setBankAlias] = useState("");

  const [checkoutModalVisible, setCheckoutModalVisible] = useState(false);

  const loadStoredConfigs = useCallback(async () => {
    try {
      const [rawMp, rawBank] = await Promise.all([
        getToken(MP_KEY),
        getToken(BANK_KEY),
      ]);
      if (rawMp) {
        const parsed = JSON.parse(rawMp) as MpAccountConfig;
        setMpConfig(parsed);
      } else {
        setMpConfig(null);
      }
      if (rawBank) {
        const parsed = JSON.parse(rawBank) as BankAccountConfig;
        setBankConfig(parsed);
      } else {
        setBankConfig(null);
      }
    } catch {
      // Ignorar si no hay datos válidos
    }
  }, [MP_KEY, BANK_KEY]);

  const loadEscrowBalance = useCallback(async () => {
    if (!showProSection) return;
    setLoadingBalance(true);
    try {
      const res = await apiClient("/api/solicitudes/recibidas");
      if (res.ok) {
        const json = await res.json();
        const list = Array.isArray(json?.data) ? json.data : [];
        let liberado = 0;
        let retenido = 0;
        for (const sol of list) {
          const monto = Number(sol?.monto_presupuestado || sol?.monto || 0);
          if (!Number.isFinite(monto) || monto <= 0) continue;
          if (sol?.estado === "FINALIZADA" && sol?.pago_estado === "LIBERADO") {
            liberado += monto;
          } else if (
            sol?.estado === "EN_PROGRESO" ||
            sol?.pago_estado === "RETENIDO"
          ) {
            retenido += monto;
          }
        }
        setEscrowLiberado(liberado);
        setEscrowRetenido(retenido);
      }
    } catch {
      // Mantener 0 si no hay conexión
    } finally {
      setLoadingBalance(false);
    }
  }, [showProSection]);

  useFocusEffect(
    useCallback(() => {
      void loadStoredConfigs();
      void loadEscrowBalance();
    }, [loadStoredConfigs, loadEscrowBalance]),
  );

  const openMpModal = () => {
    setMpInput(mpConfig?.aliasOEmail || usuario?.email || "");
    setMpModalVisible(true);
  };

  const saveMpConfig = async () => {
    const trimmed = mpInput.trim();
    if (trimmed.length < 4) {
      Alert.alert(
        "Dato inválido",
        "Ingresá tu email o alias de Mercado Pago válido.",
      );
      return;
    }
    const next: MpAccountConfig = { aliasOEmail: trimmed };
    await saveToken(MP_KEY, JSON.stringify(next));
    setMpConfig(next);
    setMpModalVisible(false);
  };

  const removeMpConfig = async () => {
    await deleteToken(MP_KEY);
    setMpConfig(null);
    setMpModalVisible(false);
  };

  const openBankModal = () => {
    setBankTitular(
      bankConfig?.titular ||
        `${usuario?.nombre || ""} ${usuario?.apellido || ""}`.trim(),
    );
    setBankNombre(bankConfig?.banco || "");
    setBankCbu(bankConfig?.cbu || "");
    setBankAlias(bankConfig?.alias || "");
    setBankModalVisible(true);
  };

  const saveBankConfig = async () => {
    const cbuClean = bankCbu.replace(/\D/g, "");
    if (!bankTitular.trim() || !bankNombre.trim()) {
      Alert.alert(
        "Campos requeridos",
        "Completá el titular y el nombre del banco.",
      );
      return;
    }
    if (cbuClean.length !== 22) {
      Alert.alert(
        "CBU inválido",
        "El CBU o CVU debe tener exactamente 22 dígitos numéricos.",
      );
      return;
    }
    const next: BankAccountConfig = {
      titular: bankTitular.trim(),
      banco: bankNombre.trim(),
      cbu: cbuClean,
      alias: bankAlias.trim(),
    };
    await saveToken(BANK_KEY, JSON.stringify(next));
    setBankConfig(next);
    setBankModalVisible(false);
  };

  const removeBankConfig = async () => {
    await deleteToken(BANK_KEY);
    setBankConfig(null);
    setBankModalVisible(false);
  };

  const formatARS = (amount: number) =>
    `$ ${amount.toLocaleString("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ARS`;

  const PaymentOption = ({
    icon,
    title,
    subtitle,
    iconColor,
    iconBg,
    isConfigured,
    onPress,
  }: {
    icon: any;
    title: string;
    subtitle: string;
    iconColor: string;
    iconBg: string;
    isConfigured: boolean;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      style={styles.settingRow}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.iconContainer, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={24} color={iconColor} />
      </View>
      <View style={styles.textContainer}>
        <Text style={[styles.settingTitle, { color: colors.text }]}>
          {title}
        </Text>
        <Text style={[styles.settingSubtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
      </View>
      {isConfigured ? (
        <View style={[styles.badge, { backgroundColor: colors.successBg }]}>
          <Text style={[styles.badgeText, { color: colors.success }]}>
            Conectado
          </Text>
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={20} color={colors.grayIcon} />
      )}
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SettingsHeader title="Métodos de Pago" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {admin && (
          <AdminNotice message="Vista de administrador: ves las secciones de cliente y profesional." />
        )}

        {showProSection && (
          <>
            <View
              style={[styles.balanceCard, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.balanceLabel}>SALDO ESCROW DISPONIBLE</Text>
              {loadingBalance ? (
                <ActivityIndicator
                  color="#FFF"
                  size="small"
                  style={{ marginVertical: 14 }}
                />
              ) : (
                <Text style={styles.balanceAmount}>
                  {formatARS(escrowLiberado)}
                </Text>
              )}
              <Text style={styles.balanceHelper}>
                {escrowRetenido > 0
                  ? `${formatARS(escrowRetenido)} retenidos en trabajos en curso.`
                  : "El dinero de tus trabajos se libera aquí."}
              </Text>
            </View>

            <Text style={[styles.sectionTitle, { color: colors.primary }]}>
              CUENTAS PARA RETIRAR DINERO
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <PaymentOption
                icon="wallet-outline"
                title="Mercado Pago"
                subtitle={
                  mpConfig
                    ? `Cuenta: ${mpConfig.aliasOEmail}`
                    : "Tocá para vincular tu alias o email"
                }
                iconColor="#009EE3"
                iconBg="#E6F5FC"
                isConfigured={Boolean(mpConfig)}
                onPress={openMpModal}
              />
              <View
                style={[
                  styles.divider,
                  { backgroundColor: colors.backgroundSelected },
                ]}
              />
              <PaymentOption
                icon="business-outline"
                title="Cuenta Bancaria (CBU)"
                subtitle={
                  bankConfig
                    ? `${bankConfig.banco} •••• ${bankConfig.cbu.slice(-4)}`
                    : "Transferencias en 24hs hábiles"
                }
                iconColor={colors.info}
                iconBg={colors.infoBg}
                isConfigured={Boolean(bankConfig)}
                onPress={openBankModal}
              />
            </View>
          </>
        )}

        {showClientSection && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.primary }]}>
              PAGOS CON MERCADO PAGO
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <PaymentOption
                icon="shield-checkmark-outline"
                title="Checkout Pro"
                subtitle="Pagás en el sitio seguro de Mercado Pago"
                iconColor="#009EE3"
                iconBg="#E6F5FC"
                isConfigured={true}
                onPress={() => setCheckoutModalVisible(true)}
              />
              <View
                style={[
                  styles.divider,
                  { backgroundColor: colors.backgroundSelected },
                ]}
              />
              <Text
                style={[
                  styles.cardHelper,
                  { color: colors.textSecondary, paddingTop: 12 },
                ]}
              >
                ExpertoYa no guarda datos de tarjetas. El pago se completa en
                Mercado Pago y queda retenido en garantía hasta que ambas partes
                confirmen la finalización.
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      {/* Modal Mercado Pago */}
      <Modal
        visible={mpModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMpModalVisible(false)}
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
              Cuenta de Mercado Pago
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
              Ingresá el email o alias CVU de tu cuenta de Mercado Pago para
              recibir retiros.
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
              placeholder="Ej: usuario@email.com o mi.alias.mp"
              placeholderTextColor={colors.textSecondary}
              value={mpInput}
              onChangeText={setMpInput}
              autoCapitalize="none"
            />
            <View style={styles.modalActions}>
              {mpConfig && (
                <TouchableOpacity
                  style={styles.modalDangerBtn}
                  onPress={removeMpConfig}
                >
                  <Text style={styles.modalDangerText}>Desvincular</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.backgroundSelected },
                ]}
                onPress={() => setMpModalVisible(false)}
              >
                <Text style={[styles.modalCancelText, { color: colors.text }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalSaveBtn,
                  { backgroundColor: colors.primary },
                ]}
                onPress={saveMpConfig}
              >
                <Text style={styles.modalSaveText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Cuenta Bancaria (CBU) */}
      <Modal
        visible={bankModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBankModalVisible(false)}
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
              Cuenta Bancaria (CBU / CVU)
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
              Ingresá los datos de tu cuenta para recibir transferencias.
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
              placeholder="Titular de la cuenta"
              placeholderTextColor={colors.textSecondary}
              value={bankTitular}
              onChangeText={setBankTitular}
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
              placeholder="Banco o entidad (ej: Banco Nación)"
              placeholderTextColor={colors.textSecondary}
              value={bankNombre}
              onChangeText={setBankNombre}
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
              placeholder="CBU / CVU (22 dígitos)"
              placeholderTextColor={colors.textSecondary}
              value={bankCbu}
              onChangeText={(t) => setBankCbu(t.replace(/\D/g, "").slice(0, 22))}
              keyboardType="numeric"
              maxLength={22}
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
              placeholder="Alias (opcional)"
              placeholderTextColor={colors.textSecondary}
              value={bankAlias}
              onChangeText={setBankAlias}
              autoCapitalize="none"
            />

            <View style={styles.modalActions}>
              {bankConfig && (
                <TouchableOpacity
                  style={styles.modalDangerBtn}
                  onPress={removeBankConfig}
                >
                  <Text style={styles.modalDangerText}>Eliminar</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.backgroundSelected },
                ]}
                onPress={() => setBankModalVisible(false)}
              >
                <Text style={[styles.modalCancelText, { color: colors.text }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalSaveBtn,
                  { backgroundColor: colors.primary },
                ]}
                onPress={saveBankConfig}
              >
                <Text style={styles.modalSaveText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Checkout Pro */}
      <Modal
        visible={checkoutModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCheckoutModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Pago Seguro con Checkout Pro
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
              Cuando aceptás un presupuesto en tus solicitudes, te redirigimos
              al entorno oficial de Mercado Pago. Tu dinero queda protegido en
              garantía (Escrow) y solo se libera al profesional cuando confirmás
              que el trabajo finalizó correctamente.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.backgroundSelected },
                ]}
                onPress={() => setCheckoutModalVisible(false)}
              >
                <Text style={[styles.modalCancelText, { color: colors.text }]}>
                  Cerrar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalSaveBtn,
                  { backgroundColor: colors.primary },
                ]}
                onPress={() => {
                  setCheckoutModalVisible(false);
                  router.push("/mis-solicitudes");
                }}
              >
                <Text style={styles.modalSaveText}>Ver Solicitudes</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: 16 },

  balanceCard: {
    padding: 24,
    borderRadius: 20,
    alignItems: "center",
    marginBottom: 24,
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 4,
  },
  balanceLabel: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  balanceAmount: {
    color: "#FFF",
    fontSize: 36,
    fontWeight: "800",
    marginVertical: 8,
  },
  balanceHelper: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    textAlign: "center",
  },

  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
    marginLeft: 16,
    letterSpacing: 1,
  },
  card: {
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    overflow: "hidden",
    marginBottom: 24,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  textContainer: { flex: 1, paddingRight: 16 },
  settingTitle: { fontSize: 16, fontWeight: "700", marginBottom: 2 },
  settingSubtitle: { fontSize: 13, fontWeight: "500" },
  divider: { height: 1, marginLeft: 80 },

  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: { fontSize: 12, fontWeight: "700" },

  cardHelper: {
    fontSize: 13,
    lineHeight: 19,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },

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
  modalDangerBtn: {
    marginRight: "auto",
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  modalDangerText: {
    color: "#EF4444",
    fontWeight: "700",
    fontSize: 14,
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
