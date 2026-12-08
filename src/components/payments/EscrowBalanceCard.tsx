import { Fragment } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@/components/ui/VectorIcons";
import {
  SkeletonBlock,
  SkeletonInline,
  SkeletonPulse,
} from "@/components/ui/Skeleton";
import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import type { EscrowResumenViewModel } from "@/hooks/useEscrowBalance";
import { EscrowEmptyState } from "./EscrowEmptyState";
import { EscrowPaymentRow } from "./EscrowPaymentRow";
import { formatARS } from "./escrowFormat";

interface EscrowBalanceCardProps {
  resumen: EscrowResumenViewModel | null;
  loading: boolean;
  refreshing?: boolean;
  error: string | null;
  onRetry: () => void;
  onPressItem: (solicitudId: string) => void;
  onPressSolicitudes?: () => void;
}

function EscrowSkeleton() {
  const colors = useTheme();

  return (
    <SkeletonPulse>
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <SkeletonBlock
          color="rgba(255,255,255,0.35)"
          width="55%"
          height={11}
        />
        <SkeletonBlock
          color="rgba(255,255,255,0.35)"
          width="70%"
          height={34}
          style={{ marginTop: 14 }}
        />
        <SkeletonBlock
          color="rgba(255,255,255,0.25)"
          width="85%"
          height={12}
          style={{ marginTop: 14 }}
        />
        <SkeletonBlock
          color="rgba(255,255,255,0.25)"
          width="65%"
          height={12}
          style={{ marginTop: 8 }}
        />
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.backgroundElement,
            borderColor: colors.border,
          },
        ]}
      >
        {[0, 1, 2].map((index) => (
          <View
            key={index}
            style={[
              styles.skeletonRow,
              index > 0 && {
                borderTopWidth: 1,
                borderTopColor: colors.border,
              },
            ]}
          >
            <SkeletonBlock
              color={colors.backgroundSelected}
              width={42}
              height={42}
              borderRadius={13}
            />
            <View style={{ flex: 1, gap: 8 }}>
              <SkeletonBlock
                color={colors.backgroundSelected}
                width="60%"
                height={12}
              />
              <SkeletonBlock
                color={colors.backgroundSelected}
                width="40%"
                height={10}
              />
            </View>
            <SkeletonBlock
              color={colors.backgroundSelected}
              width={80}
              height={16}
            />
          </View>
        ))}
      </View>
    </SkeletonPulse>
  );
}

function EscrowErrorCard({
  message,
  onRetry,
}: {
  message: string | null;
  onRetry: () => void;
}) {
  const colors = useTheme();
  const { scaleFont } = useAccessibility();

  return (
    <View
      style={[
        styles.errorCard,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={[styles.errorIconBubble, { backgroundColor: colors.warningBg }]}>
        <Ionicons
          name="cloud-offline-outline"
          size={28}
          color={colors.warning}
        />
      </View>
      <Text
        style={[
          styles.errorTitle,
          { color: colors.text, fontSize: scaleFont(16) },
        ]}
      >
        No pudimos cargar tu saldo
      </Text>
      <Text
        style={[
          styles.errorBody,
          { color: colors.textSecondary, fontSize: scaleFont(13) },
        ]}
      >
        {message || "Revisá tu conexión e intentá de nuevo."}
      </Text>
      <TouchableOpacity
        style={[styles.retryButton, { backgroundColor: colors.primary }]}
        onPress={onRetry}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Reintentar carga del saldo"
      >
        <Ionicons name="refresh" size={16} color="#FFFFFF" />
        <Text style={[styles.retryButtonText, { fontSize: scaleFont(13) }]}>
          Reintentar
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export function EscrowBalanceCard({
  resumen,
  loading,
  refreshing = false,
  error,
  onRetry,
  onPressItem,
  onPressSolicitudes,
}: EscrowBalanceCardProps) {
  const colors = useTheme();
  const { scaleFont } = useAccessibility();

  if (loading && !resumen) {
    return <EscrowSkeleton />;
  }

  if (error && !resumen) {
    return <EscrowErrorCard message={error} onRetry={onRetry} />;
  }

  if (!resumen) {
    return null;
  }

  const totalLiberado = resumen.totalPendiente + resumen.totalAcreditado;
  const sinLiberados = totalLiberado === 0 && resumen.items.length === 0;

  if (sinLiberados) {
    return (
      <>
        <EscrowEmptyState onPressSolicitudes={onPressSolicitudes} />
        {resumen.totalRetenido > 0 && (
          <View
            style={[
              styles.retained,
              {
                backgroundColor: colors.infoBg,
                borderColor: colors.info,
              },
            ]}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={18}
              color={colors.info}
            />
            <Text
              style={[
                styles.retainedText,
                { color: colors.text, fontSize: scaleFont(12) },
              ]}
            >
              {formatARS(resumen.totalRetenido)} retenidos en trabajos en
              curso. Se liberan cuando ambas partes confirmen.
            </Text>
          </View>
        )}
      </>
    );
  }

  const hayPendientes =
    resumen.totalPendiente > 0 ||
    resumen.items.some((item) => item.estado === "PENDIENTE");
  const pendiente = hayPendientes;

  return (
    <>
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <View style={styles.heroHeader}>
          <Text
            style={[styles.heroLabel, { fontSize: scaleFont(11) }]}
          >
            DINERO A RECIBIR
          </Text>
          {refreshing && (
            <SkeletonInline
              color="rgba(255,255,255,0.55)"
              width={44}
              height={6}
            />
          )}
        </View>

        <Text style={[styles.heroAmount, { fontSize: scaleFont(34) }]}>
          {formatARS(totalLiberado)}
        </Text>
        <Text style={[styles.heroCurrency, { fontSize: scaleFont(11) }]}>
          ARS
        </Text>

        <View style={styles.heroChipRow}>
          <View style={styles.heroChip}>
            <Ionicons
              name={pendiente ? "time-outline" : "checkmark-circle-outline"}
              size={13}
              color="#FFFFFF"
            />
            <Text
              style={[styles.heroChipText, { fontSize: scaleFont(11) }]}
            >
              {pendiente ? "Pendiente de acreditación" : "Acreditado"}
            </Text>
          </View>
        </View>

        {resumen.totalPendiente > 0 && resumen.totalAcreditado > 0 && (
          <Text style={[styles.heroHelper, { fontSize: scaleFont(12) }]}>
            Ya acreditado: {formatARS(resumen.totalAcreditado)}
          </Text>
        )}

        <Text style={[styles.heroHelper, { fontSize: scaleFont(12) }]}>
          {resumen.totalRetenido > 0
            ? `${formatARS(resumen.totalRetenido)} retenidos en trabajos en curso.`
            : "El dinero de tus trabajos se libera acá."}
        </Text>
      </View>

      {error && (
        <View
          style={[
            styles.warning,
            {
              backgroundColor: colors.warningBg,
              borderColor: colors.warning,
            },
          ]}
        >
          <Ionicons
            name="cloud-offline-outline"
            size={18}
            color={colors.warning}
          />
          <Text
            style={[
              styles.warningText,
              { color: colors.text, fontSize: scaleFont(12) },
            ]}
          >
            No pudimos actualizar el saldo. Mostramos los últimos datos
            conocidos.
          </Text>
          <TouchableOpacity
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Reintentar actualización del saldo"
          >
            <Text
              style={[
                styles.warningAction,
                { color: colors.primary, fontSize: scaleFont(12) },
              ]}
            >
              Reintentar
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {resumen.items.length > 0 && (
        <>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.primary, fontSize: scaleFont(12) },
            ]}
          >
            TRABAJOS LIBERADOS
          </Text>
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.backgroundElement,
                borderColor: colors.border,
              },
            ]}
          >
            {resumen.items.map((item, index) => (
              <Fragment key={item.id}>
                {index > 0 && (
                  <View
                    style={[styles.divider, { backgroundColor: colors.border }]}
                  />
                )}
                <EscrowPaymentRow
                  item={item}
                  onPress={() => onPressItem(item.solicitudId)}
                />
              </Fragment>
            ))}
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hero: {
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
  heroHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.8)",
    fontWeight: "800",
    letterSpacing: 1,
  },
  heroAmount: {
    color: "#FFFFFF",
    fontWeight: "800",
    marginTop: 8,
    textAlign: "center",
  },
  heroCurrency: {
    color: "rgba(255,255,255,0.8)",
    fontWeight: "700",
    letterSpacing: 1,
    marginTop: 2,
  },
  heroChipRow: {
    marginTop: 10,
  },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  heroChipText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  heroHelper: {
    color: "rgba(255,255,255,0.9)",
    textAlign: "center",
    marginTop: 10,
  },
  sectionTitle: {
    fontWeight: "800",
    marginBottom: 8,
    marginLeft: 16,
    letterSpacing: 1,
    marginTop: 4,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 24,
  },
  divider: {
    height: 1,
    marginLeft: 68,
  },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  warningText: {
    flex: 1,
    lineHeight: 17,
  },
  warningAction: {
    fontWeight: "800",
  },
  retained: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 24,
  },
  retainedText: {
    flex: 1,
    lineHeight: 17,
  },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
  errorCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    marginBottom: 24,
  },
  errorIconBubble: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  errorTitle: {
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },
  errorBody: {
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 300,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 16,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
});
