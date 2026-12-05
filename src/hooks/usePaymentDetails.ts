import {
  paymentsApi,
  type EstadoPago,
  type PagoRetenidoEvent,
  type PaymentDetails,
} from "@/services/payments";
import { API_URL } from "@/utils/api";
import { getToken } from "@/utils/secureStore";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { io, type Socket } from "socket.io-client";

const ESTADOS_FINALES: EstadoPago[] = [
  "RETENIDO",
  "LIBERADO",
  "FALLIDO",
  "CANCELADO",
  "REEMBOLSADO",
  "CONTRACARGO",
  "EN_DISPUTA",
  "REVISION_MANUAL",
];

// El socket es la fuente principal: el polling arranca más espaciado y aplica
// backoff progresivo mientras no haya cambios (5 s -> 10 s -> 15 s sin socket,
// 10 s -> 15 s con socket conectado).
const POLLING_BASE_MS = 5000;
const POLLING_CON_SOCKET_MS = 10000;
const POLLING_BACKOFF_PASO_MS = 5000;
const POLLING_MAX_MS = 15000;
const MAX_POLLING_MS = 30000;
const VENTANA_SYNC_RECIENTE_MS = 8000;

const esEstadoFinal = (estado?: EstadoPago | null) =>
  Boolean(estado && ESTADOS_FINALES.includes(estado));

const estaPendiente = (details: PaymentDetails | null) =>
  !details?.pago?.estado || !esEstadoFinal(details.pago.estado);

const snapshot = (details: PaymentDetails | null): string =>
  JSON.stringify({
    estado: details?.pago?.estado ?? null,
    confirmaciones: details?.confirmaciones ?? null,
    payout: details?.payout?.estado ?? null,
    comprobante: details?.comprobante_url ?? null,
  });

type UsePaymentDetailsOptions = {
  enabled?: boolean;
};

export function usePaymentDetails(
  solicitudId?: string,
  { enabled = true }: UsePaymentDetailsOptions = {},
) {
  const [details, setDetails] = useState<PaymentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);

  const mountedRef = useRef(true);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detailsRef = useRef<PaymentDetails | null>(null);
  const solicitudIdRef = useRef<string | undefined>(solicitudId);
  const lastSyncRef = useRef(0);
  const inFlightRef = useRef<{
    solicitudId: string;
    token: object;
    promise: Promise<PaymentDetails | null>;
  } | null>(null);
  const pollingActivoRef = useRef(false);
  const ultimoSnapshotRef = useRef<string | null>(null);
  const socketConectadoRef = useRef(false);
  const yaConectadoRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const enabledRef = useRef(enabled);
  const pausadoPorBackgroundRef = useRef(false);
  const pausadoPorFocoRef = useRef(false);

  solicitudIdRef.current = solicitudId;

  const stopPolling = useCallback(() => {
    pollingActivoRef.current = false;
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (mountedRef.current) setPolling(false);
  }, []);

  const cargar = useCallback(
    (silent = false): Promise<PaymentDetails | null> => {
      if (!solicitudId) {
        setLoading(false);
        return Promise.resolve(null);
      }

      const enVuelo = inFlightRef.current;
      if (enVuelo && enVuelo.solicitudId === solicitudId) {
        if (!silent) {
          setLoading(true);
          return enVuelo.promise.finally(() => {
            if (mountedRef.current) setLoading(false);
          });
        }
        return enVuelo.promise;
      }

      if (!silent) setLoading(true);

      const token = {};
      const promise = (async () => {
        try {
          const data = await paymentsApi.getDetails(solicitudId);
          if (!mountedRef.current || solicitudIdRef.current !== solicitudId) {
            return data;
          }
          setDetails(data);
          detailsRef.current = data;
          setError(null);
          lastSyncRef.current = Date.now();
          if (esEstadoFinal(data.pago?.estado)) stopPolling();
          return data;
        } catch (e) {
          if (mountedRef.current) {
            setError(
              e instanceof Error
                ? e.message
                : "No se pudo obtener el estado del pago.",
            );
          }
          return null;
        } finally {
          if (mountedRef.current && !silent) setLoading(false);
          if (inFlightRef.current?.token === token) {
            inFlightRef.current = null;
          }
        }
      })();

      inFlightRef.current = { solicitudId, token, promise };
      return promise;
    },
    [solicitudId, stopPolling],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setPollingTimedOut(false);
    await cargar(true);
    if (mountedRef.current) setRefreshing(false);
  }, [cargar]);

  const startPolling = useCallback(() => {
    if (!solicitudId) return;
    if (!enabledRef.current || appStateRef.current !== "active") return;

    const estadoActual = detailsRef.current?.pago?.estado;
    if (estadoActual && esEstadoFinal(estadoActual)) {
      stopPolling();
      return;
    }

    stopPolling();
    setPollingTimedOut(false);
    pollingActivoRef.current = true;
    setPolling(true);

    const inicio = Date.now();
    let delay = socketConectadoRef.current
      ? POLLING_CON_SOCKET_MS
      : POLLING_BASE_MS;

    ultimoSnapshotRef.current = snapshot(detailsRef.current);

    function programar() {
      if (!pollingActivoRef.current) return;
      timeoutRef.current = setTimeout(() => {
        void tick();
      }, delay);
    }

    async function tick() {
      if (!pollingActivoRef.current) return;

      const data = await cargar(true);
      if (!pollingActivoRef.current) return;

      if (data && esEstadoFinal(data.pago?.estado)) {
        stopPolling();
        return;
      }

      if (Date.now() - inicio >= MAX_POLLING_MS) {
        stopPolling();
        if (mountedRef.current) setPollingTimedOut(true);
        return;
      }

      const actual = snapshot(data);
      const huboCambios = actual !== ultimoSnapshotRef.current;
      ultimoSnapshotRef.current = actual;

      const base = socketConectadoRef.current
        ? POLLING_CON_SOCKET_MS
        : POLLING_BASE_MS;
      delay = huboCambios
        ? base
        : Math.min(Math.max(delay + POLLING_BACKOFF_PASO_MS, base), POLLING_MAX_MS);

      programar();
    }

    programar();
  }, [cargar, solicitudId, stopPolling]);

  // Reinicia el estado local cuando cambia la solicitud asociada.
  useEffect(() => {
    inFlightRef.current = null;
    lastSyncRef.current = 0;
    yaConectadoRef.current = false;
  }, [solicitudId]);

  useEffect(() => {
    mountedRef.current = true;
    void cargar();

    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [cargar, stopPolling]);

  // Pausa el polling al perder foco y refresca una sola vez al recuperarlo.
  useEffect(() => {
    enabledRef.current = enabled;

    if (!enabled) {
      pausadoPorFocoRef.current = pollingActivoRef.current;
      stopPolling();
      return;
    }

    const actual = detailsRef.current;
    const pendiente = estaPendiente(actual);

    if (actual && pendiente) void cargar(true);

    if (pausadoPorFocoRef.current) {
      pausadoPorFocoRef.current = false;
      if (pendiente) startPolling();
    }
  }, [enabled, cargar, startPolling, stopPolling]);

  // Pausa el polling en segundo plano y re-sincroniza al volver a foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      const anterior = appStateRef.current;
      appStateRef.current = state;

      if (state !== "active") {
        // En iOS puede emitirse "inactive" y luego "background": no perder el
        // deseo de reanudar si la primera transición ya detuvo el polling.
        if (pollingActivoRef.current) {
          pausadoPorBackgroundRef.current = true;
        }
        stopPolling();
        return;
      }

      if (anterior === "active") return;

      const veniaPausado = pausadoPorBackgroundRef.current;
      pausadoPorBackgroundRef.current = false;

      const actual = detailsRef.current;
      const pendiente = estaPendiente(actual);

      if (pendiente && enabledRef.current) void cargar(true);

      if (veniaPausado && pendiente && enabledRef.current) startPolling();
    });

    return () => subscription.remove();
  }, [cargar, startPolling, stopPolling]);

  useEffect(() => {
    if (!solicitudId) return;

    let socket: Socket | null = null;
    let cancelado = false;

    (async () => {
      const token = await getToken("auth_token");
      if (!token || cancelado) return;

      socket = io(API_URL, {
        auth: { token },
        transports: ["websocket"],
      });

      socket.on("pago:retenido", (payload: PagoRetenidoEvent) => {
        if (payload?.solicitudId === solicitudId) {
          stopPolling();
          void cargar(true);
        }
      });

      socket.on("connect", () => {
        socketConectadoRef.current = true;
        const reconexion = yaConectadoRef.current;
        yaConectadoRef.current = true;

        if (esEstadoFinal(detailsRef.current?.pago?.estado)) return;

        const sincronizadoReciente =
          Date.now() - lastSyncRef.current < VENTANA_SYNC_RECIENTE_MS;

        // Primera conexión con datos frescos: no duplicar la carga inicial.
        // Reconexiones o datos viejos: re-sincronizar.
        if (reconexion || !sincronizadoReciente) void cargar(true);
      });

      socket.on("disconnect", () => {
        socketConectadoRef.current = false;
      });
    })();

    return () => {
      cancelado = true;
      socketConectadoRef.current = false;
      socket?.disconnect();
    };
  }, [solicitudId, cargar, stopPolling]);

  return {
    details,
    loading,
    refreshing,
    error,
    polling,
    pollingTimedOut,
    refresh,
    startPolling,
    stopPolling,
  };
}
