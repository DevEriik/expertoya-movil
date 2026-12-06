import { useCallback, useEffect, useMemo, useState } from "react";
import { DeviceEventEmitter } from "react-native";
import { useSolicitudesRealtime } from "@/hooks/useSolicitudesRealtime";
import {
  paymentsApi,
  type EscrowItem,
  type EscrowSummary,
} from "@/services/payments";

type UseEscrowBalanceOptions = {
  enabled?: boolean;
};

export type EscrowItemEstado = "PENDIENTE" | "ACREDITADO" | "EN_REVISION";

export interface EscrowItemViewModel {
  id: string;
  solicitudId: string;
  titulo: string;
  cliente: string;
  fechaLiberacion: string | null;
  bruto: number;
  comision: number;
  feeMp: number;
  neto: number;
  estado: EscrowItemEstado;
  pagoEstado: string;
  payoutEstado: string | null;
}

export interface EscrowResumenViewModel {
  moneda: string;
  totalPendiente: number;
  totalAcreditado: number;
  totalRetenido: number;
  items: EscrowItemViewModel[];
}

const ESTADOS_EN_REVISION = new Set([
  "EN_DISPUTA",
  "REVISION_MANUAL",
  "CONTRACARGO",
]);

const ESTADOS_ACREDITADOS = new Set([
  "PAGADO",
  "ACREDITADO",
  "COMPLETADO",
  "LIQUIDADO",
]);

const normalizarEstado = (value: string | null | undefined): string =>
  (value ?? "").trim().toUpperCase();

function toAmount(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value !== "string") return 0;

  let normalized = value.trim().replace(/\s/g, "");
  if (!normalized) return 0;

  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : 0;
}

const sum = (
  items: EscrowItemViewModel[],
  selector: (item: EscrowItemViewModel) => number,
): number => items.reduce((total, item) => total + selector(item), 0);

const esAcreditado = (item: EscrowItem): boolean => {
  if (item.payout?.pagado_en) return true;
  return ESTADOS_ACREDITADOS.has(normalizarEstado(item.payout?.estado));
};

const mapItem = (item: EscrowItem): EscrowItemViewModel => {
  const pagoEstado = normalizarEstado(item.pago_estado);
  const enRevision = ESTADOS_EN_REVISION.has(pagoEstado);
  const acreditado = esAcreditado(item);

  return {
    id: `${item.solicitud_id}:${item.payout?.estado ?? "sin-payout"}`,
    solicitudId: item.solicitud_id,
    titulo: item.servicio.trim() || "Trabajo finalizado",
    cliente: item.cliente.trim() || "Cliente",
    fechaLiberacion: item.fecha_liberacion,
    bruto: toAmount(item.monto_total),
    comision: toAmount(item.comision_plataforma),
    feeMp: toAmount(item.fee_mp),
    neto: toAmount(item.neto_profesional),
    estado: enRevision
      ? "EN_REVISION"
      : acreditado
        ? "ACREDITADO"
        : "PENDIENTE",
    pagoEstado,
    payoutEstado: item.payout?.estado ?? null,
  };
};

export function useEscrowBalance({
  enabled = true,
}: UseEscrowBalanceOptions = {}) {
  const [summary, setSummary] = useState<EscrowSummary | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (options: { silent?: boolean; bypassCache?: boolean } = {}) => {
      if (!enabled) {
        setLoading(false);
        return null;
      }

      if (!options.silent) setLoading(true);

      try {
        const data = await paymentsApi.getEscrowSummary({
          bypassCache: options.bypassCache,
        });
        setSummary(data);
        setError(null);
        return data;
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "No se pudo obtener el saldo escrow.",
        );
        return null;
      } finally {
        if (!options.silent) setLoading(false);
      }
    },
    [enabled],
  );

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setRefreshing(true);
    await load({ silent: true, bypassCache: true });
    setRefreshing(false);
  }, [enabled, load]);

  useEffect(() => {
    if (enabled) {
      void load({ bypassCache: false });
    } else {
      setLoading(false);
    }
  }, [enabled, load]);

  // Socket compartido: los eventos de pago y de solicitudes refrescan el saldo.
  useSolicitudesRealtime({
    enabled,
    onCambio: () => {
      void refresh();
    },
    onPago: () => {
      void refresh();
    },
  });

  // Evento local que se emite al confirmar la finalización desde el detalle.
  useEffect(() => {
    if (!enabled) return undefined;

    const subscription = DeviceEventEmitter.addListener(
      "escrow:changed",
      () => {
        void refresh();
      },
    );

    return () => subscription.remove();
  }, [enabled, refresh]);

  const resumen = useMemo<EscrowResumenViewModel | null>(() => {
    if (!summary) return null;

    const liberados = summary.items
      .filter((item) => {
        const estado = normalizarEstado(item.pago_estado);
        return estado === "" || estado === "LIBERADO";
      })
      .map(mapItem);

    const retenidos = summary.items
      .filter(
        (item) => normalizarEstado(item.pago_estado) === "RETENIDO",
      )
      .map(mapItem);

    const totales = summary.totales;

    return {
      moneda: summary.moneda,
      totalPendiente: totales
        ? toAmount(totales.liberado_pendiente)
        : sum(
            liberados.filter((item) => item.estado === "PENDIENTE"),
            (item) => item.neto,
          ),
      totalAcreditado: totales
        ? toAmount(totales.acreditado)
        : sum(
            liberados.filter((item) => item.estado === "ACREDITADO"),
            (item) => item.neto,
          ),
      totalRetenido: totales
        ? toAmount(totales.retenido)
        : sum(retenidos, (item) => item.neto || item.bruto),
      items: liberados,
    };
  }, [summary]);

  return {
    summary,
    resumen,
    loading,
    refreshing,
    error,
    refresh,
  };
}
