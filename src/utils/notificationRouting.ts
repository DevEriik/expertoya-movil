export type Href = string;

export const RUTA_BANDEJA = "/notificaciones" as const;

const PATRONES_VALIDOS = [
  /^\/chat\/[A-Za-z0-9_-]+$/,
  /^\/llamada\/[A-Za-z0-9_-]+$/,
  /^\/call\/[A-Za-z0-9_-]+(\?.*)?$/,
  /^\/pagos\/[A-Za-z0-9_-]+$/,
  /^\/solicitudes$/,
  /^\/mis-solicitudes(\?.*)?$/,
  /^\/edit-profile(\?.*)?$/,
  /^\/notificaciones$/,
];

export function resolverRutaNotificacion(
  data: unknown,
  userRole?: string,
): Href {
  if (!data || typeof data !== "object") {
    return RUTA_BANDEJA;
  }

  const record = data as Record<string, unknown>;
  const tipo = String(record.type ?? record.tipo ?? "").toUpperCase();
  const solicitudId =
    typeof record.solicitudId === "string" ? record.solicitudId.trim() : "";
  const roomUrl =
    typeof record.roomUrl === "string" ? record.roomUrl.trim() : "";

  if (tipo === "LLAMADA_ENTRANTE" && solicitudId && roomUrl) {
    const callerName =
      typeof record.callerName === "string" ? record.callerName : "";
    const callerAvatar =
      typeof record.callerAvatar === "string" ? record.callerAvatar : "";
    const params = new URLSearchParams({
      roomUrl,
      otherName: callerName,
      otherAvatar: callerAvatar,
      role: userRole || "cliente",
      fromPush: "1",
    });
    return `/call/${solicitudId}?${params.toString()}`;
  }

  if (tipo === "RATE_SERVICE_REMINDER" && solicitudId) {
    return `/mis-solicitudes?solicitudId=${encodeURIComponent(solicitudId)}&openRate=1`;
  }

  if (tipo === "NEW_REVIEW" || tipo === "NUEVA_RESENA") {
    const resenaId =
      typeof record.resenaId === "string" ? record.resenaId.trim() : "";
    return `/edit-profile?openReviews=1${resenaId ? `&resenaId=${encodeURIComponent(resenaId)}` : ""}`;
  }

  const ruta = record.ruta;
  if (typeof ruta !== "string") {
    return RUTA_BANDEJA;
  }

  const limpia = ruta.trim();

  if (!PATRONES_VALIDOS.some((patron) => patron.test(limpia))) {
    return RUTA_BANDEJA;
  }

  return limpia;
}
