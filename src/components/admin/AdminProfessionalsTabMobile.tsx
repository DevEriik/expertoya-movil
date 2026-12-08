import { Ionicons } from "@/components/ui/VectorIcons";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

interface ProfesionalItem {
  id: string;
  estado_auditoria: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  cuit: string | null;
  matricula_documento: string | null;
  dni_frente: string | null;
  dni_dorso: string | null;
  selfie_biometrica: string | null;
  antecedentes_penales: string | null;
  certificado_no_deudor: string | null;
  constancia_afip: string | null;
  oficios?: { id: number; nombre_oficio: string }[];
  usuario: {
    nombre: string;
    apellido: string;
    email: string;
    telefono: string | null;
  };
}

interface PreviewDocState {
  url: string;
  label: string;
  profesional: string;
  isPdf: boolean;
}

const MOTIVOS_RECHAZO = [
  "Documentación no legible o incompleta",
  "Fotografía del DNI borrosa, cortada o con reflejos",
  "Selfie biométrica no clara o no coincide con el DNI",
  "Constancia de AFIP desactualizada o con CUIT incorrecto",
  "Matrícula profesional inválida o no concordante con el oficio",
];

const API_BASE = "https://expertoya-backend.onrender.com";

function resolveDocUrl(path: string | null): string | null {
  if (!path || path.trim() === "" || path.includes("[object Object]"))
    return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const clean = path.replace(/\\/g, "/");
  return `${API_BASE}/${clean.startsWith("/") ? clean.slice(1) : clean}`;
}

export function AdminProfessionalsTabMobile({
  token,
  onNotify,
}: {
  token: string | null;
  onNotify: (tipo: "success" | "error", texto: string) => void;
}) {
  const { isDarkMode: isDark } = useAccessibility();
  const colors = useTheme();

  const [subTab, setSubTab] = useState<"PENDIENTE" | "APROBADO">("PENDIENTE");
  const [items, setItems] = useState<ProfesionalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<PreviewDocState | null>(null);
  const [imgLoadError, setImgLoadError] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<ProfesionalItem | null>(
    null,
  );
  const [selectedMotivo, setSelectedMotivo] = useState<number | "otro">(0);
  const [customMotivo, setCustomMotivo] = useState("");

  const palette = {
    surface: colors.backgroundElement || (isDark ? "#1F2937" : "#FFFFFF"),
    surfaceAlt: isDark ? "#111827" : "#F8FAFC",
    textPrimary: isDark ? "#FFFFFF" : "#1A237E",
    textSecondary: colors.textSecondary || (isDark ? "#A0AAB2" : "#64748B"),
    brandOrange: colors.primary || (isDark ? "#FFB74D" : "#FF8A00"),
    accentTeal: isDark ? "#33EFA5" : "#00BFA5",
    success: isDark ? "#34D399" : "#10B981",
    danger: isDark ? "#F87171" : "#EF4444",
    border: isDark ? "#334155" : "#E5E7EB",
    divider: isDark ? "#263244" : "#F1F5F9",
  };

  const cargarLista = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/admin/professionals?status=${subTab}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data) ? data : []);
      } else {
        onNotify("error", "No se pudo cargar la lista de profesionales.");
      }
    } catch {
      onNotify("error", "Error de conexión al cargar profesionales.");
    } finally {
      setLoading(false);
    }
  }, [token, subTab, onNotify]);

  useEffect(() => {
    void cargarLista();
  }, [cargarLista]);

  const handleAprobar = async (prof: ProfesionalItem) => {
    if (!token) return;
    setActionLoadingId(prof.id);
    try {
      const res = await fetch(
        `${API_BASE}/api/admin/professionals/${prof.id}/approve`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        setItems((prev) => prev.filter((p) => p.id !== prof.id));
        onNotify(
          "success",
          `${prof.usuario.nombre} ${prof.usuario.apellido} aprobado. Se envió confirmación por correo.`,
        );
      } else {
        onNotify("error", "No se pudo aprobar el profesional.");
      }
    } catch {
      onNotify("error", "Error de red al aprobar profesional.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRechazarConfirmar = async () => {
    if (!token || !rejectTarget) return;
    const motivoFinal =
      selectedMotivo === "otro"
        ? customMotivo.trim()
        : MOTIVOS_RECHAZO[selectedMotivo];

    if (!motivoFinal) {
      onNotify("error", "Ingresá el motivo del rechazo.");
      return;
    }

    setActionLoadingId(rejectTarget.id);
    try {
      const res = await fetch(
        `${API_BASE}/api/admin/professionals/${rejectTarget.id}/reject`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ motivo: motivoFinal }),
        },
      );
      if (res.ok) {
        setItems((prev) => prev.filter((p) => p.id !== rejectTarget.id));
        onNotify(
          "success",
          `Solicitud de ${rejectTarget.usuario.nombre} rechazada y notificada.`,
        );
        setRejectTarget(null);
        setCustomMotivo("");
      } else {
        onNotify("error", "No se pudo rechazar la solicitud.");
      }
    } catch {
      onNotify("error", "Error de red al rechazar la solicitud.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const openDocumentModal = (
    path: string | null,
    label: string,
    profesional: string,
  ) => {
    const url = resolveDocUrl(path);
    if (!url) {
      onNotify("error", `No hay archivo disponible para ${label}.`);
      return;
    }
    const isPdf = url.toLowerCase().includes(".pdf");
    setImgLoadError(false);
    setPreviewDoc({ url, label, profesional, isPdf });
  };

  const openExternalDoc = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      onNotify("error", "No se pudo abrir el documento externamente.");
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.topBar}>
        <View style={styles.subTabs}>
          {(["PENDIENTE", "APROBADO"] as const).map((st) => {
            const active = subTab === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setSubTab(st)}
                style={[
                  styles.subTabBtn,
                  {
                    backgroundColor: active
                      ? palette.accentTeal
                      : palette.surface,
                    borderColor: active ? palette.accentTeal : palette.border,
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
                  {st === "PENDIENTE" ? "Solicitantes" : "Auditados"}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          onPress={() => void cargarLista()}
          style={[
            styles.refreshBtn,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="refresh" size={15} color={palette.textPrimary} />
          <Text
            style={{
              fontWeight: "600",
              fontSize: 12,
              color: palette.textPrimary,
            }}
          >
            Actualizar
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={palette.brandOrange} />
          <Text
            style={{
              fontWeight: "500",
              fontSize: 13,
              color: palette.textSecondary,
            }}
          >
            Cargando profesionales...
          </Text>
        </View>
      ) : items.length === 0 ? (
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
              fontSize: 15,
              color: palette.textPrimary,
              marginTop: 8,
            }}
          >
            {subTab === "PENDIENTE"
              ? "No hay profesionales pendientes de aprobación"
              : "No hay profesionales auditados para mostrar"}
          </Text>
        </View>
      ) : (
        items.map((prof) => {
          const docs = [
            { label: "DNI Frente", path: prof.dni_frente },
            { label: "DNI Dorso", path: prof.dni_dorso },
            { label: "Selfie", path: prof.selfie_biometrica },
            { label: "AFIP", path: prof.constancia_afip },
            { label: "Antecedentes", path: prof.antecedentes_penales },
            { label: "Matrícula", path: prof.matricula_documento },
          ].filter((d) => Boolean(resolveDocUrl(d.path)));

          const busy = actionLoadingId === prof.id;
          const nombreCompleto = `${prof.usuario.nombre} ${prof.usuario.apellido}`;

          return (
            <View
              key={prof.id}
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 16,
                      color: palette.textPrimary,
                    }}
                  >
                    {nombreCompleto}
                  </Text>
                  <Text
                    style={{
                      fontWeight: "500",
                      fontSize: 12,
                      color: palette.textSecondary,
                    }}
                  >
                    {prof.usuario.email}
                    {prof.usuario.telefono ? ` · ${prof.usuario.telefono}` : ""}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor:
                        subTab === "APROBADO"
                          ? isDark
                            ? "#064E3B"
                            : "#ECFDF5"
                          : isDark
                            ? "#451A03"
                            : "#FFFBEB",
                    },
                  ]}
                >
                  <Ionicons
                    name={subTab === "APROBADO" ? "checkmark-circle" : "time"}
                    size={13}
                    color={
                      subTab === "APROBADO"
                        ? palette.success
                        : palette.brandOrange
                    }
                  />
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 11,
                      color:
                        subTab === "APROBADO"
                          ? palette.success
                          : palette.brandOrange,
                    }}
                  >
                    {subTab === "APROBADO" ? "Validado" : "Pendiente"}
                  </Text>
                </View>
              </View>

              <Text
                style={{
                  fontWeight: "500",
                  fontSize: 12,
                  color: palette.textSecondary,
                  marginTop: 6,
                }}
              >
                CUIT: {prof.cuit || "Sin CUIT"} · Oficios:{" "}
                {prof.oficios && prof.oficios.length > 0
                  ? prof.oficios.map((o) => o.nombre_oficio).join(", ")
                  : "Sin especificar"}
              </Text>

              {docs.length > 0 && (
                <View style={styles.docsRow}>
                  {docs.map((doc) => (
                    <TouchableOpacity
                      key={doc.label}
                      onPress={() =>
                        openDocumentModal(doc.path, doc.label, nombreCompleto)
                      }
                      style={[
                        styles.docChip,
                        {
                          backgroundColor: palette.surfaceAlt,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name="document-text-outline"
                        size={13}
                        color={palette.accentTeal}
                      />
                      <Text
                        style={{
                          fontWeight: "600",
                          fontSize: 11,
                          color: palette.textPrimary,
                          textDecorationLine: "underline",
                        }}
                      >
                        {doc.label}
                      </Text>
                      <Ionicons
                        name="eye-outline"
                        size={12}
                        color={palette.textSecondary}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {subTab === "PENDIENTE" && (
                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => void handleAprobar(prof)}
                    style={[
                      styles.approveBtn,
                      { backgroundColor: palette.success },
                    ]}
                  >
                    <Ionicons
                      name="checkmark-circle"
                      size={15}
                      color="#FFFFFF"
                    />
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 13,
                        color: "#FFFFFF",
                      }}
                    >
                      {busy ? "Procesando..." : "Aprobar"}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => {
                      setRejectTarget(prof);
                      setSelectedMotivo(0);
                      setCustomMotivo("");
                    }}
                    style={[
                      styles.rejectBtn,
                      {
                        borderColor: palette.danger,
                        backgroundColor: "transparent",
                      },
                    ]}
                  >
                    <Ionicons
                      name="close-circle"
                      size={15}
                      color={palette.danger}
                    />
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 13,
                        color: palette.danger,
                      }}
                    >
                      Rechazar
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })
      )}

      {/* Modal de Vista Previa de Imagen / Documentación */}
      <Modal
        visible={Boolean(previewDoc)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.previewModalCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: palette.divider },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontWeight: "800",
                    fontSize: 16,
                    color: palette.textPrimary,
                  }}
                >
                  {previewDoc?.label}
                </Text>
                <Text
                  style={{
                    fontWeight: "500",
                    fontSize: 12,
                    color: palette.textSecondary,
                    marginTop: 2,
                  }}
                >
                  {previewDoc?.profesional}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setPreviewDoc(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={palette.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.previewViewport,
                {
                  backgroundColor: palette.surfaceAlt,
                  borderColor: palette.border,
                },
              ]}
            >
              {previewDoc?.isPdf ? (
                Platform.OS === "web" ? (
                  <iframe
                    src={previewDoc.url}
                    title={previewDoc.label}
                    style={{
                      width: "100%",
                      height: 360,
                      border: "none",
                      borderRadius: 12,
                    }}
                  />
                ) : (
                  <View style={styles.pdfFallbackBox}>
                    <Ionicons
                      name="document-text-outline"
                      size={36}
                      color={palette.brandOrange}
                    />
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 14,
                        color: palette.textPrimary,
                        textAlign: "center",
                      }}
                    >
                      Documento PDF adjunto
                    </Text>
                    <Text
                      style={{
                        fontWeight: "400",
                        fontSize: 12,
                        color: palette.textSecondary,
                        textAlign: "center",
                      }}
                    >
                      Podés abrirlo en el visor del dispositivo si necesitás
                      ampliar páginas.
                    </Text>
                    <TouchableOpacity
                      onPress={() => void openExternalDoc(previewDoc.url)}
                      style={[
                        styles.externalOpenBtn,
                        { backgroundColor: palette.brandOrange },
                      ]}
                    >
                      <Ionicons name="open-outline" size={15} color="#FFFFFF" />
                      <Text
                        style={{
                          fontWeight: "700",
                          fontSize: 12,
                          color: "#FFFFFF",
                        }}
                      >
                        Abrir PDF
                      </Text>
                    </TouchableOpacity>
                  </View>
                )
              ) : imgLoadError ? (
                <View style={styles.pdfFallbackBox}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={34}
                    color={palette.danger}
                  />
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 13,
                      color: palette.textPrimary,
                      textAlign: "center",
                    }}
                  >
                    No se pudo cargar la imagen del documento
                  </Text>
                  <Text
                    style={{
                      fontWeight: "400",
                      fontSize: 12,
                      color: palette.textSecondary,
                      textAlign: "center",
                    }}
                  >
                    Verificá que el archivo exista en el servidor o intentá
                    nuevamente.
                  </Text>
                </View>
              ) : (
                previewDoc && (
                  <Image
                    source={{ uri: previewDoc.url }}
                    resizeMode="contain"
                    style={styles.previewImage}
                    onError={() => setImgLoadError(true)}
                  />
                )
              )}
            </View>

            <View
              style={[styles.modalFooter, { borderTopColor: palette.divider }]}
            >
              <TouchableOpacity
                onPress={() => setPreviewDoc(null)}
                style={[
                  styles.closePreviewBtn,
                  { backgroundColor: palette.textPrimary },
                ]}
              >
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: palette.surface,
                  }}
                >
                  Cerrar vista previa
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Rechazo */}
      <Modal
        visible={Boolean(rejectTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setRejectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: palette.divider },
              ]}
            >
              <Text
                style={{
                  fontWeight: "800",
                  fontSize: 16,
                  color: palette.textPrimary,
                }}
              >
                Rechazar solicitud
              </Text>
              <TouchableOpacity onPress={() => setRejectTarget(null)}>
                <Ionicons
                  name="close"
                  size={20}
                  color={palette.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 340 }}>
              {MOTIVOS_RECHAZO.map((m, idx) => {
                const active = selectedMotivo === idx;
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setSelectedMotivo(idx)}
                    style={[
                      styles.optionRow,
                      {
                        borderColor: active ? palette.danger : palette.border,
                        backgroundColor: active
                          ? isDark
                            ? "#3F1D24"
                            : "#FEF2F2"
                          : palette.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: active ? "700" : "500",
                        fontSize: 12,
                        color: palette.textPrimary,
                      }}
                    >
                      {m}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                onPress={() => setSelectedMotivo("otro")}
                style={[
                  styles.optionRow,
                  {
                    borderColor:
                      selectedMotivo === "otro"
                        ? palette.danger
                        : palette.border,
                    backgroundColor:
                      selectedMotivo === "otro"
                        ? isDark
                          ? "#3F1D24"
                          : "#FEF2F2"
                        : palette.surfaceAlt,
                  },
                ]}
              >
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 12,
                    color: palette.textPrimary,
                  }}
                >
                  Otro motivo (escribir detalle)
                </Text>
              </TouchableOpacity>

              {selectedMotivo === "otro" && (
                <TextInput
                  multiline
                  numberOfLines={3}
                  value={customMotivo}
                  onChangeText={setCustomMotivo}
                  placeholder="Indicá el motivo del rechazo..."
                  placeholderTextColor={palette.textSecondary}
                  style={[
                    styles.textInput,
                    {
                      color: palette.textPrimary,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceAlt,
                    },
                  ]}
                />
              )}
            </ScrollView>

            <View style={styles.actionsRow}>
              <TouchableOpacity
                onPress={() => setRejectTarget(null)}
                style={[styles.cancelBtn, { borderColor: palette.border }]}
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
                onPress={() => void handleRechazarConfirmar()}
                style={[
                  styles.confirmDangerBtn,
                  { backgroundColor: palette.danger },
                ]}
              >
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 13,
                    color: "#FFFFFF",
                  }}
                >
                  Confirmar Rechazo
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
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  subTabs: { flexDirection: "row", gap: 8 },
  subTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  centerBox: { paddingVertical: 32, alignItems: "center", gap: 10 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 8 },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  docsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  docChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionsRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  approveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  previewModalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  previewViewport: {
    borderRadius: 14,
    borderWidth: 1,
    minHeight: 280,
    maxHeight: 420,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    overflow: "hidden",
  },
  previewImage: {
    width: "100%",
    height: 340,
    borderRadius: 10,
  },
  pdfFallbackBox: {
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 10,
  },
  externalOpenBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 4,
  },
  modalFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingTop: 10,
    borderTopWidth: 1,
  },
  closePreviewBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  optionRow: {
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    minHeight: 76,
    textAlignVertical: "top",
  },
  cancelBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  confirmDangerBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
  },
});
