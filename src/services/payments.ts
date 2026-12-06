import Config from "react-native-config";
import { apiClient } from "@/utils/api";

export type EstadoPago =
  | "PENDIENTE"
  | "RETENIDO"
  | "LIBERADO"
  | "FALLIDO"
  | "CANCELADO"
  | "REEMBOLSADO"
  | "CONTRACARGO"
  | "EN_DISPUTA"
  | "REVISION_MANUAL";

export type Moneda = "ARS";

export interface PreferenciaPago {
  pago_id: string;
  preference_id: string;
  init_point: string;
  sandbox_init_point: string;
  monto_total: string;
  comision_plataforma: string;
  neto_estimado_profesional: string;
  moneda: Moneda;
  expira_en: string;
}

export interface Pago {
  id: string;
  estado: EstadoPago;
  monto_total: string;
  comision_plataforma: string;
  fee_mp: string;
  neto_profesional: string;
  mp_payment_id: string | null;
  mp_status: string | null;
  fecha_pago: string | null;
  fecha_aprobacion: string | null;
  fecha_liberacion: string | null;
}

export interface Confirmaciones {
  cliente: boolean;
  profesional: boolean;
  cliente_en: string | null;
  profesional_en: string | null;
}

export interface Payout {
  id: string;
  estado: string;
  monto: string;
  metodo: string;
  pagado_en: string | null;
}

export interface EscrowPayout {
  estado: string;
  monto: string;
  metodo: string;
  pagado_en: string | null;
}

export interface EscrowItem {
  solicitud_id: string;
  servicio: string;
  cliente: string;
  fecha_liberacion: string | null;
  monto_total: string;
  comision_plataforma: string;
  fee_mp: string;
  neto_profesional: string;
  pago_estado: string;
  payout: EscrowPayout | null;
}

export interface EscrowTotales {
  liberado_pendiente: string;
  acreditado: string;
  retenido: string;
}

export interface EscrowSummary {
  ok: boolean;
  moneda: Moneda;
  totales: EscrowTotales | null;
  items: EscrowItem[];
}

export interface PaymentDetails {
  ok: boolean;
  solicitud_id: string;
  estado_solicitud: string;
  monto_acordado: string;
  pago: Pago | null;
  confirmaciones: Confirmaciones;
  payout: Payout | null;
  comprobante_disponible: boolean;
  comprobante_url: string | null;
}

export interface CreatePreferenceResponse {
  ok: boolean;
  preferencia: PreferenciaPago;
}

export interface ConfirmCompletionResponse {
  ok: boolean;
  confirmado_cliente: boolean;
  confirmado_profesional: boolean;
  puede_liberar: boolean;
  liberado: boolean;
  estado_pago: EstadoPago;
}

export interface ComprobanteResponse {
  ok: boolean;
  comprobante_url: string;
  pago_id: string;
  estado_pago: EstadoPago;
}

export interface PagoRetenidoEvent {
  solicitudId: string;
  pagoId: string;
  estado: "RETENIDO";
  montoTotal: string;
  moneda: Moneda;
  comprobanteUrl: string | null;
}

export class PaymentsApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PaymentsApiError";
    this.status = status;
  }
}

type PaymentRequestOptions = RequestInit & { bypassCache?: boolean };

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: unknown, fallback = ""): string => {
  if (typeof value === "string" && value.trim().length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
};

const asNullableString = (value: unknown): string | null => {
  const text = asString(value);
  return text.length > 0 ? text : null;
};

const normalizeEscrowPayout = (value: unknown): EscrowPayout | null => {
  if (!isRecord(value)) return null;

  return {
    estado: asString(value.estado ?? value.status),
    monto: asString(value.monto ?? value.amount, "0"),
    metodo: asString(value.metodo ?? value.method),
    pagado_en: asNullableString(
      value.pagado_en ?? value.fecha_pago ?? value.paid_at,
    ),
  };
};

const normalizeEscrowItem = (value: unknown): EscrowItem | null => {
  if (!isRecord(value)) return null;

  const solicitudId = asString(
    value.solicitud_id ?? value.solicitudId ?? value.id,
  );
  if (!solicitudId) return null;

  const servicioRaw = value.servicio ?? value.titulo_servicio ?? value.titulo;
  const servicio = isRecord(servicioRaw)
    ? asString(
        servicioRaw.titulo_servicio ??
          servicioRaw.titulo ??
          servicioRaw.nombre,
      )
    : asString(servicioRaw);

  const clienteRaw =
    value.cliente ?? value.cliente_nombre ?? value.nombre_cliente;
  const cliente = isRecord(clienteRaw)
    ? asString(clienteRaw.nombre_completo) ||
      `${asString(clienteRaw.nombre)} ${asString(clienteRaw.apellido)}`.trim()
    : asString(clienteRaw);

  return {
    solicitud_id: solicitudId,
    servicio,
    cliente,
    fecha_liberacion: asNullableString(
      value.fecha_liberacion ??
        value.fecha_liberacion_pago ??
        value.fecha_liberado_en ??
        value.fecha_pago ??
        value.fechaLiberacion,
    ),
    monto_total: asString(
      value.monto_total ?? value.monto_acordado ?? value.monto,
      "0",
    ),
    comision_plataforma: asString(
      value.comision_plataforma ?? value.comision,
      "0",
    ),
    fee_mp: asString(value.fee_mp, "0"),
    neto_profesional: asString(
      value.neto_profesional ?? value.monto_neto ?? value.neto,
      "0",
    ),
    pago_estado: asString(
      value.pago_estado ?? value.estado_pago ?? value.estado,
    ),
    payout: normalizeEscrowPayout(value.payout),
  };
};

const normalizeEscrowSummary = (raw: unknown): EscrowSummary => {
  const root = isRecord(raw) ? raw : {};
  const data = isRecord(root.data) ? root.data : null;
  const resumen = isRecord(root.resumen) ? root.resumen : null;
  const payload = data ?? resumen ?? root;

  const tieneItems =
    Array.isArray(payload.items) ||
    Array.isArray(payload.pagos) ||
    Array.isArray(root.items);
  const itemsRaw = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(payload.pagos)
      ? payload.pagos
      : Array.isArray(root.items)
        ? root.items
        : [];

  const items = itemsRaw
    .map(normalizeEscrowItem)
    .filter((item): item is EscrowItem => item !== null);

  const totalesRaw = isRecord(payload.totales)
    ? payload.totales
    : isRecord(payload.totals)
      ? payload.totals
      : isRecord(root.totales)
        ? root.totales
        : isRecord(root.totals)
          ? root.totals
          : null;

  // Si el backend cambia el contrato, preferimos mostrar el estado de error
  // con reintento antes que un saldo vacío que parezca real.
  if (!tieneItems && !totalesRaw) {
    throw new Error("El resumen de pagos no tiene el formato esperado.");
  }

  return {
    ok: payload.ok !== false,
    moneda: "ARS",
    totales: totalesRaw
      ? {
          liberado_pendiente: asString(
            totalesRaw.liberado_pendiente ??
              totalesRaw.pendiente ??
              totalesRaw.total_liberado_pendiente,
            "0",
          ),
          acreditado: asString(
            totalesRaw.acreditado ?? totalesRaw.total_acreditado,
            "0",
          ),
          retenido: asString(
            totalesRaw.retenido ?? totalesRaw.total_retenido,
            "0",
          ),
        }
      : null,
    items,
  };
};

async function leerError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return data?.error || data?.message || `Error ${response.status}`;
  } catch {
    return `Error ${response.status}`;
  }
}

async function request<T>(
  endpoint: string,
  options?: PaymentRequestOptions,
): Promise<T> {
  const response = await apiClient(endpoint, options);

  if (!response.ok) {
    throw new PaymentsApiError(await leerError(response), response.status);
  }

  return (await response.json()) as T;
}

export const paymentsApi = {
  createPreference(solicitudId: string): Promise<CreatePreferenceResponse> {
    return request<CreatePreferenceResponse>("/api/payments/preferences", {
      method: "POST",
      body: JSON.stringify({ solicitud_id: solicitudId }),
    });
  },

  getDetails(solicitudId: string): Promise<PaymentDetails> {
    return request<PaymentDetails>(`/api/payments/solicitud/${solicitudId}`);
  },

  async getEscrowSummary(options?: {
    bypassCache?: boolean;
  }): Promise<EscrowSummary> {
    const raw = await request<unknown>("/api/payments/profesional/resumen", {
      bypassCache: options?.bypassCache,
    });
    return normalizeEscrowSummary(raw);
  },

  confirmCompletion(
    solicitudId: string,
  ): Promise<ConfirmCompletionResponse> {
    return request<ConfirmCompletionResponse>(
      `/api/payments/solicitud/${solicitudId}/confirm`,
      { method: "POST" },
    );
  },

  getComprobante(solicitudId: string): Promise<ComprobanteResponse> {
    return request<ComprobanteResponse>(
      `/api/payments/${solicitudId}/comprobante`,
    );
  },
};

export function getCheckoutUrl(preferencia: PreferenciaPago): string {
  if (preferencia.moneda !== "ARS") {
    throw new Error("Solo se aceptan pagos en ARS.");
  }

  const usarProduccion = Config.MP_ENV === "production";

  return usarProduccion
    ? preferencia.init_point
    : preferencia.sandbox_init_point || preferencia.init_point;
}
