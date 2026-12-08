import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

interface DisputaItem {
  id: string;
  solicitud_id: string;
  motivo: string;
  descripcion: string | null;
  estado:
    | "ABIERTA"
    | "RESUELTA_CLIENTE"
    | "RESUELTA_REEMBOLSO_PARCIAL"
    | "RESUELTA_PROFESIONAL";
  monto_retenido: string | number | null;
  resolucion_admin: string | null;
  abierta_en: string;
  solicitud?: {
    servicio?: { titulo_servicio?: string };
    cliente?: { nombre?: string; apellido?: string; email?: string };
    profesional?: {
      usuario?: { nombre?: string; apellido?: string; email?: string };
    };
    pagos?: Array<{ monto_total?: string | number }>;
  } | null;
}

interface MensajeAuditado {
  id: string;
  contenido: string;
  enviado_en: string;
  remitente: {
    nombre: string;
    apellido: string;
    rol: string;
  };
}

type DecisionTipo =
  "REEMBOLSO_TOTAL" | "REEMBOLSO_PARCIAL" | "LIBERAR_PROFESIONAL";

const OPCIONES_DICTAMEN: Array<{
  id: DecisionTipo;
  titulo: string;
  desc: string;
}> = [
  {
    id: "REEMBOLSO_TOTAL",
    titulo: "Devolución Total al Cliente (100%)",
    desc: "Reembolsa el total retenido al cliente y cancela la solicitud.",
  },
  {
    id: "REEMBOLSO_PARCIAL",
    titulo: "Devolución Parcial al Cliente",
    desc: "Devuelve un monto acordado al cliente y libera el remanente neto.",
  },
  {
    id: "LIBERAR_PROFESIONAL",
    titulo: "Fallar a favor del Profesional (Liberar Pago)",
    desc: "Desestima el reclamo y habilita la liberación del pago al profesional.",
  },
];

const API_BASE = "https://expertoya-backend.onrender.com";

const formatearARS = (valor?: string | number | null) => {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) return `$ ${valor ?? "0.00"}`;
  return `$ ${n.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export function AdminDisputasTabMobile({
  token,
  onNotify,
}: {
  token: string | null;
  onNotify: (tipo: "success" | "error", texto: string) => void;
}) {
  const { isDarkMode: isDark } = useAccessibility();
  const colors = useTheme();

  const [disputas, setDisputas] = useState<DisputaItem[]>([]);
  const [filtro, setFiltro] = useState<string>("TODOS");
  const [loading, setLoading] = useState(false);

  const [chatModal, setChatModal] = useState<{
    disputa: DisputaItem;
    mensajes: MensajeAuditado[];
  } | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);

  const [resolveModal, setResolveModal] = useState<DisputaItem | null>(null);
  const [decision, setDecision] = useState<DecisionTipo>("REEMBOLSO_TOTAL");
  const [montoParcial, setMontoParcial] = useState("");
  const [justificacion, setJustificacion] = useState("");
  const [suspenderMalaFe, setSuspenderMalaFe] = useState(false);
  const [diasSuspension, setDiasSuspension] = useState<number>(7);
  const [submitting, setSubmitting] = useState(false);

  const palette = {
    surface: colors.backgroundElement || (isDark ? "#1F2937" : "#FFFFFF"),
    surfaceAlt: isDark ? "#111827" : "#F8FAFC",
    textPrimary: isDark ? "#FFFFFF" : "#1A237E",
    textSecondary: colors.textSecondary || (isDark ? "#A0AAB2" : "#64748B"),
    warning: isDark ? "#FBBF24" : "#D97706",
    warningBg: isDark ? "rgba(251, 191, 36, 0.14)" : "#FFFBEB",
    warningBorder: isDark ? "rgba(251, 191, 36, 0.35)" : "#FDE68A",
    danger: isDark ? "#F87171" : "#EF4444",
    dangerBg: isDark ? "rgba(248, 113, 113, 0.14)" : "#FFF5F5",
    success: isDark ? "#34D399" : "#10B981",
    border: isDark ? "#334155" : "#E5E7EB",
    divider: isDark ? "#263244" : "#F1F5F9",
  };

  const cargarDisputas = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const q = filtro !== "TODOS" ? `?estado=${filtro}` : "";
      const res = await fetch(`${API_BASE}/api/disputas/admin/todas${q}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDisputas(Array.isArray(data.disputas) ? data.disputas : []);
      } else {
        onNotify("error", "No se pudieron cargar las disputas.");
      }
    } catch {
      onNotify("error", "Error de red al cargar disputas.");
    } finally {
      setLoading(false);
    }
  }, [token, filtro, onNotify]);

  useEffect(() => {
    void cargarDisputas();
  }, [cargarDisputas]);

  const abrirChatSoloLectura = async (d: DisputaItem) => {
    if (!token) return;
    setLoadingChat(true);
    try {
      const res = await fetch(`${API_BASE}/api/disputas/admin/${d.id}/chat`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setChatModal({
          disputa: data.disputa || d,
          mensajes: Array.isArray(data.mensajes) ? data.mensajes : [],
        });
      } else {
        onNotify("error", "No se pudo recuperar el chat de auditoría.");
      }
    } catch {
      onNotify("error", "Error de red al abrir el chat.");
    } finally {
      setLoadingChat(false);
    }
  };

  const abrirDictamen = (d: DisputaItem) => {
    const retenido = Number(
      d.monto_retenido ?? d.solicitud?.pagos?.[0]?.monto_total ?? 0,
    );
    setResolveModal(d);
    setDecision("REEMBOLSO_TOTAL");
    setMontoParcial(retenido > 0 ? (retenido / 2).toFixed(2) : "");
    setJustificacion("");
    setSuspenderMalaFe(false);
    setDiasSuspension(7);
  };

  const confirmarDictamen = async () => {
    if (!token || !resolveModal) return;
    if (!justificacion.trim()) {
      onNotify("error", "Ingresá la justificación obligatoria del dictamen.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/disputas/admin/${resolveModal.id}/resolver`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            decision,
            monto_reembolsado:
              decision === "REEMBOLSO_PARCIAL"
                ? Number(montoParcial)
                : undefined,
            resolucion_admin: justificacion.trim(),
            suspender_profesional: suspenderMalaFe,
            dias_suspension: suspenderMalaFe ? diasSuspension : 0,
          }),
        },
      );

      if (res.ok) {
        onNotify("success", "Resolución emitida y notificada a ambas partes.");
        setResolveModal(null);
        setChatModal(null);
        void cargarDisputas();
      } else {
        const err = await res.json().catch(() => ({}));
        onNotify("error", err.error || "No se pudo resolver la disputa.");
      }
    } catch {
      onNotify("error", "Error de conexión al resolver la disputa.");
    } finally {
      setSubmitting(false);
    }
  };

  const abiertasCount = disputas.filter((d) => d.estado === "ABIERTA").length;
  const montoCustodiaActual = resolveModal
    ? formatearARS(
        resolveModal.monto_retenido ??
          resolveModal.solicitud?.pagos?.[0]?.monto_total ??
          0,
      )
    : "$ 0,00";

  return (
    <View style={styles.wrapper}>
      {abiertasCount > 0 && (
        <View
          style={[
            styles.alertBox,
            {
              backgroundColor: palette.dangerBg,
              borderColor: palette.danger,
            },
          ]}
        >
          <Ionicons name="warning" size={20} color={palette.danger} />
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontWeight: "700",
                fontSize: 13,
                color: palette.textPrimary,
              }}
            >
              {abiertasCount}{" "}
              {abiertasCount === 1
                ? "reclamo con fondos congelados"
                : "reclamos con fondos congelados"}
            </Text>
            <Text
              style={{
                fontWeight: "500",
                fontSize: 11,
                color: palette.textSecondary,
              }}
            >
              Revisá el chat en solo lectura y emití el dictamen.
            </Text>
          </View>
          <TouchableOpacity onPress={() => void cargarDisputas()}>
            <Ionicons name="refresh" size={16} color={palette.danger} />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filtersRow}
      >
        {[
          { id: "TODOS", label: "Todos" },
          { id: "ABIERTA", label: "Abiertas" },
          { id: "RESUELTA_CLIENTE", label: "Reembolso Total" },
          { id: "RESUELTA_REEMBOLSO_PARCIAL", label: "Reembolso Parcial" },
          { id: "RESUELTA_PROFESIONAL", label: "Liberado al Pro" },
        ].map((f) => {
          const active = filtro === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => setFiltro(f.id)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? palette.danger : palette.surface,
                  borderColor: active ? palette.danger : palette.border,
                },
              ]}
            >
              <Text
                style={{
                  fontWeight: "700",
                  fontSize: 12,
                  color: active ? "#FFFFFF" : palette.textPrimary,
                }}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={palette.danger} />
        </View>
      ) : disputas.length === 0 ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="checkmark-circle" size={28} color={palette.success} />
          <Text
            style={{
              fontWeight: "700",
              fontSize: 14,
              color: palette.textPrimary,
              marginTop: 6,
            }}
          >
            Sin disputas en esta categoría
          </Text>
        </View>
      ) : (
        disputas.map((d) => {
          const isOpen = d.estado === "ABIERTA";
          const monto =
            d.monto_retenido ?? d.solicitud?.pagos?.[0]?.monto_total ?? 0;
          const cliente = d.solicitud?.cliente;
          const proUser = d.solicitud?.profesional?.usuario;

          return (
            <View
              key={d.id}
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: isOpen ? palette.danger : palette.border,
                },
              ]}
            >
              <View style={styles.cardTop}>
                <View style={styles.rowGap}>
                  <Ionicons
                    name={isOpen ? "lock-closed" : "checkmark-circle"}
                    size={14}
                    color={isOpen ? palette.danger : palette.success}
                  />
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 12,
                      color: isOpen ? palette.danger : palette.success,
                    }}
                  >
                    {d.estado}
                  </Text>
                </View>

                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: palette.warning,
                  }}
                >
                  Custodia: {formatearARS(monto)}
                </Text>
              </View>

              <Text
                style={{
                  fontWeight: "700",
                  fontSize: 14,
                  color: palette.textPrimary,
                }}
              >
                Motivo: {d.motivo}
              </Text>

              <Text
                style={{
                  fontWeight: "500",
                  fontSize: 12,
                  color: palette.textSecondary,
                }}
              >
                Cliente:{" "}
                {cliente ? `${cliente.nombre} ${cliente.apellido}` : "Cliente"}{" "}
                · Profesional:{" "}
                {proUser
                  ? `${proUser.nombre} ${proUser.apellido}`
                  : "Profesional"}
              </Text>

              {d.descripcion && (
                <Text
                  style={{
                    fontWeight: "400",
                    fontSize: 12,
                    color: palette.textSecondary,
                    fontStyle: "italic",
                  }}
                >
                  "{d.descripcion}"
                </Text>
              )}

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  disabled={loadingChat}
                  onPress={() => void abrirChatSoloLectura(d)}
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: palette.surfaceAlt,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={14}
                    color={palette.textPrimary}
                  />
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 12,
                      color: palette.textPrimary,
                    }}
                  >
                    Chat (Solo Lectura)
                  </Text>
                </TouchableOpacity>

                {isOpen && (
                  <TouchableOpacity
                    onPress={() => abrirDictamen(d)}
                    style={[
                      styles.primaryDangerBtn,
                      { backgroundColor: palette.danger },
                    ]}
                  >
                    <Ionicons
                      name="shield-checkmark"
                      size={14}
                      color="#FFFFFF"
                    />
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 12,
                        color: "#FFFFFF",
                      }}
                    >
                      Resolver
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })
      )}

      <Modal
        visible={Boolean(chatModal)}
        transparent
        animationType="slide"
        onRequestClose={() => setChatModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: palette.divider },
              ]}
            >
              <View style={styles.rowGap}>
                <Ionicons
                  name="lock-closed"
                  size={16}
                  color={palette.warning}
                />
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 15,
                    color: palette.textPrimary,
                  }}
                >
                  Chat — Modo Solo Lectura
                </Text>
              </View>
              <TouchableOpacity onPress={() => setChatModal(null)}>
                <Ionicons
                  name="close"
                  size={20}
                  color={palette.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 320 }}>
              {chatModal?.mensajes.length === 0 ? (
                <Text
                  style={{
                    fontWeight: "500",
                    fontSize: 12,
                    color: palette.textSecondary,
                    paddingVertical: 20,
                    textAlign: "center",
                  }}
                >
                  No hay mensajes registrados en esta disputa.
                </Text>
              ) : (
                chatModal?.mensajes.map((m) => (
                  <View
                    key={m.id}
                    style={[
                      styles.msgBox,
                      {
                        backgroundColor: palette.surfaceAlt,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 11,
                        color: palette.textPrimary,
                      }}
                    >
                      {m.remitente.nombre} {m.remitente.apellido} (
                      {m.remitente.rol})
                    </Text>
                    <Text
                      style={{
                        fontWeight: "400",
                        fontSize: 12,
                        color: palette.textSecondary,
                        marginTop: 2,
                      }}
                    >
                      {m.contenido}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>

            <View
              style={[styles.modalFooter, { borderTopColor: palette.divider }]}
            >
              <TouchableOpacity
                onPress={() => setChatModal(null)}
                style={[
                  styles.cancelActionBtn,
                  { borderColor: palette.border },
                ]}
              >
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 12,
                    color: palette.textSecondary,
                  }}
                >
                  Cerrar
                </Text>
              </TouchableOpacity>

              {chatModal?.disputa.estado === "ABIERTA" && (
                <TouchableOpacity
                  onPress={() => abrirDictamen(chatModal.disputa)}
                  style={[
                    styles.confirmActionBtn,
                    { backgroundColor: palette.danger },
                  ]}
                >
                  <Ionicons name="shield-checkmark" size={14} color="#FFFFFF" />
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 12,
                      color: "#FFFFFF",
                    }}
                  >
                    Emitir Resolución
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(resolveModal)}
        transparent
        animationType="slide"
        onRequestClose={() => !submitting && setResolveModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            {/* Header con ícono, título y fondos en custodia */}
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: palette.divider },
              ]}
            >
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.headerIconBox,
                    { backgroundColor: palette.dangerBg },
                  ]}
                >
                  <Ionicons
                    name="shield-checkmark"
                    size={20}
                    color={palette.danger}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 17,
                      color: palette.textPrimary,
                    }}
                  >
                    Dictamen Financiero y Moderación
                  </Text>
                  <Text
                    style={{
                      fontWeight: "500",
                      fontSize: 12,
                      color: palette.textSecondary,
                      marginTop: 2,
                    }}
                  >
                    Fondos en custodia:{" "}
                    <Text
                      style={{
                        fontWeight: "700",
                        color: palette.textPrimary,
                      }}
                    >
                      {montoCustodiaActual}
                    </Text>
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                disabled={submitting}
                onPress={() => setResolveModal(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={palette.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ maxHeight: 420 }}
              contentContainerStyle={{ gap: 14, paddingVertical: 4 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: palette.textPrimary,
                  }}
                >
                  Destino de los fondos retenidos:
                </Text>

                {OPCIONES_DICTAMEN.map((op) => {
                  const selected = decision === op.id;
                  return (
                    <TouchableOpacity
                      key={op.id}
                      activeOpacity={0.8}
                      onPress={() => setDecision(op.id)}
                      style={[
                        styles.dictamenOptionCard,
                        {
                          borderColor: selected
                            ? palette.danger
                            : palette.border,
                          backgroundColor: selected
                            ? palette.dangerBg
                            : palette.surface,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontWeight: "700",
                          fontSize: 13,
                          color: selected
                            ? palette.danger
                            : palette.textPrimary,
                        }}
                      >
                        {op.titulo}
                      </Text>
                      <Text
                        style={{
                          fontWeight: "400",
                          fontSize: 12,
                          color: palette.textSecondary,
                          marginTop: 2,
                          lineHeight: 17,
                        }}
                      >
                        {op.desc}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {decision === "REEMBOLSO_PARCIAL" && (
                <View style={{ gap: 6 }}>
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 12,
                      color: palette.textPrimary,
                    }}
                  >
                    Monto a reembolsar al cliente (ARS) *:
                  </Text>
                  <TextInput
                    keyboardType="numeric"
                    value={montoParcial}
                    onChangeText={setMontoParcial}
                    placeholder="Ej: 15000"
                    placeholderTextColor={palette.textSecondary}
                    style={[
                      styles.singleInput,
                      {
                        color: palette.textPrimary,
                        borderColor: palette.border,
                        backgroundColor: palette.surfaceAlt,
                      },
                    ]}
                  />
                </View>
              )}

              {/* Caja de suspensión temporal por mala fe */}
              <View
                style={[
                  styles.malaFeBox,
                  {
                    backgroundColor: palette.warningBg,
                    borderColor: palette.warningBorder,
                  },
                ]}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setSuspenderMalaFe((prev) => !prev)}
                  style={styles.malaFeToggle}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      {
                        borderColor: suspenderMalaFe
                          ? palette.warning
                          : palette.textSecondary,
                        backgroundColor: suspenderMalaFe
                          ? palette.warning
                          : isDark
                            ? "#374151"
                            : "#4B5563",
                      },
                    ]}
                  >
                    {suspenderMalaFe && (
                      <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                    )}
                  </View>

                  <Ionicons
                    name="person-remove-outline"
                    size={16}
                    color={palette.warning}
                  />

                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 13,
                      color: palette.textPrimary,
                      flex: 1,
                    }}
                  >
                    Aplicar suspensión temporal al profesional por mala fe
                  </Text>
                </TouchableOpacity>

                {suspenderMalaFe && (
                  <View style={styles.daysRow}>
                    <Text
                      style={{
                        fontWeight: "600",
                        fontSize: 12,
                        color: palette.textSecondary,
                      }}
                    >
                      Duración:
                    </Text>
                    {[3, 7, 15, 30].map((d) => {
                      const activeDay = diasSuspension === d;
                      return (
                        <TouchableOpacity
                          key={d}
                          onPress={() => setDiasSuspension(d)}
                          style={[
                            styles.dayChip,
                            {
                              backgroundColor: activeDay
                                ? palette.warning
                                : palette.surface,
                              borderColor: activeDay
                                ? palette.warning
                                : palette.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontWeight: "700",
                              fontSize: 11,
                              color: activeDay
                                ? "#FFFFFF"
                                : palette.textPrimary,
                            }}
                          >
                            {d}d
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Justificación obligatoria */}
              <View style={{ gap: 6 }}>
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: palette.textPrimary,
                  }}
                >
                  Justificación del Dictamen (Obligatorio) *:
                </Text>
                <TextInput
                  multiline
                  numberOfLines={3}
                  value={justificacion}
                  onChangeText={setJustificacion}
                  placeholder="Explica la resolución basándote en los mensajes auditados y las condiciones del servicio..."
                  placeholderTextColor={palette.textSecondary}
                  style={[
                    styles.textInput,
                    {
                      color: palette.textPrimary,
                      borderColor: palette.border,
                      backgroundColor: palette.surface,
                    },
                  ]}
                />
              </View>

              {/* Nota legal de auditoría y escrow */}
              <View
                style={[
                  styles.escrowNoticeBox,
                  {
                    backgroundColor: palette.surfaceAlt,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Ionicons
                  name="warning-outline"
                  size={15}
                  color={palette.warning}
                />
                <Text
                  style={{
                    fontWeight: "400",
                    fontSize: 11,
                    color: palette.textSecondary,
                    flex: 1,
                    lineHeight: 16,
                  }}
                >
                  Esta acción actualizará el estado del pago escrow, registrará
                  el dictamen en auditoría y enviará la notificación oficial a
                  ambas partes.
                </Text>
              </View>
            </ScrollView>

            {/* Footer con Cancelar y Confirmar Resolución */}
            <View
              style={[styles.modalFooter, { borderTopColor: palette.divider }]}
            >
              <TouchableOpacity
                disabled={submitting}
                onPress={() => setResolveModal(null)}
                style={styles.cancelActionBtn}
              >
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: palette.textSecondary,
                  }}
                >
                  Cancelar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={submitting || !justificacion.trim()}
                onPress={() => void confirmarDictamen()}
                style={[
                  styles.confirmActionBtn,
                  {
                    backgroundColor: palette.danger,
                    opacity: submitting || !justificacion.trim() ? 0.55 : 1,
                  },
                ]}
              >
                <Ionicons name="shield-checkmark" size={15} color="#FFFFFF" />
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: "#FFFFFF",
                  }}
                >
                  {submitting ? "Resolviendo..." : "Confirmar Resolución"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  alertBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  filtersRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  centerBox: { paddingVertical: 32, alignItems: "center" },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 8 },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowGap: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  primaryDangerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  msgBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  dictamenOptionCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  singleInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
  },
  malaFeBox: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  malaFeToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  daysRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 26,
  },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    fontSize: 13,
    minHeight: 84,
    textAlignVertical: "top",
  },
  escrowNoticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  cancelActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
});
