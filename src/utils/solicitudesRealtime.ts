import { DeviceEventEmitter, AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import { io, Socket } from "socket.io-client";
import { API_URL } from "./api";
import { ensureAuthToken } from "./authSession";

/**
 * Socket único de solicitudes.
 *
 * Antes cada pantalla que usaba `useSolicitudesRealtime` abría su propio
 * socket. Ahora todas comparten esta conexión: se abre cuando hay al menos un
 * suscriptor y la app está en foreground, y se cierra cuando no queda nadie
 * escuchando o la app pasa a background.
 */

export type SolicitudesRealtimeEstado =
  | "connecting"
  | "connected"
  | "disconnected";

export interface SolicitudesRealtimeHandlers {
  onContador?: (pendientes: number) => void;
  onCambio?: () => void;
  onCambioCliente?: () => void;
  onPago?: () => void;
  onEstado?: (estado: SolicitudesRealtimeEstado) => void;
}

const suscriptores = new Set<SolicitudesRealtimeHandlers>();

let socket: Socket | null = null;
let estado: SolicitudesRealtimeEstado = "disconnected";
let ultimoContador: number | null = null;
let conectando: Promise<void> | null = null;
let habilitado = false;
let listenersInicializados = false;
let reintentosSinToken = 0;

function actualizarEstado(next: SolicitudesRealtimeEstado): void {
  if (estado === next) return;
  estado = next;
  suscriptores.forEach((h) => h.onEstado?.(next));
}

function publicarContador(pendientes: number): void {
  ultimoContador = pendientes;
  suscriptores.forEach((h) => h.onContador?.(pendientes));
}

function publicarCambio(evento: "onCambio" | "onCambioCliente"): void {
  suscriptores.forEach((h) => h[evento]?.());
}

function publicarPago(): void {
  suscriptores.forEach((h) => h.onPago?.());
}

function inicializarListeners(): void {
  if (listenersInicializados) return;
  listenersInicializados = true;

  AppState.addEventListener("change", (next: AppStateStatus) => {
    if (next === "active") {
      habilitado = suscriptores.size > 0;
      if (habilitado) conectar();
      return;
    }

    // En background no tiene sentido mantener el socket abierto.
    habilitado = false;
    desconectar();
  });

  // Un 401 ya limpia la sesión en el apiClient; acá cortamos el socket para no
  // seguir recibiendo eventos del usuario anterior.
  DeviceEventEmitter.addListener("onUnauthorized", () => {
    ultimoContador = null;
    habilitado = false;
    desconectar();
  });
}

function conectar(): void {
  if (!habilitado || socket || conectando || suscriptores.size === 0) return;

  actualizarEstado("connecting");

  conectando = (async () => {
    const token = await ensureAuthToken();
    if (!habilitado || suscriptores.size === 0) {
      actualizarEstado("disconnected");
      return;
    }
    if (!token) {
      actualizarEstado("disconnected");
      // Puede pasar si el socket se intenta abrir antes de hidratar la sesión.
      if (habilitado && suscriptores.size > 0 && reintentosSinToken < 5) {
        reintentosSinToken += 1;
        setTimeout(() => {
          if (habilitado && suscriptores.size > 0) conectar();
        }, 5_000);
      }
      return;
    }
    reintentosSinToken = 0;

    const nuevoSocket = io(API_URL, {
      auth: { token, canal: "solicitudes" },
      transports: ["websocket"],
      reconnectionDelay: 2_000,
      reconnectionDelayMax: 15_000,
    });
    socket = nuevoSocket;

    nuevoSocket.on("connect", () => actualizarEstado("connected"));
    nuevoSocket.on("disconnect", () => actualizarEstado("disconnected"));
    nuevoSocket.on("connect_error", () => actualizarEstado("disconnected"));

    nuevoSocket.on(
      "solicitudes:contador",
      (data: { pendientes?: number } | undefined) => {
        const pendientes = Number(data?.pendientes);
        if (Number.isFinite(pendientes)) publicarContador(pendientes);
      },
    );
    nuevoSocket.on("solicitudes:cambio", () => publicarCambio("onCambio"));
    nuevoSocket.on("solicitudes:mias-cambio", () =>
      publicarCambio("onCambioCliente"),
    );
    nuevoSocket.on("pago:retenido", () => publicarPago());
    nuevoSocket.on("pago:liberado", () => publicarPago());
    nuevoSocket.on("pago:acreditado", () => publicarPago());
  })()
    .catch(() => actualizarEstado("disconnected"))
    .finally(() => {
      conectando = null;
    });
}

function desconectar(): void {
  const actual = socket;
  socket = null;
  conectando = null;

  if (actual) {
    actual.removeAllListeners();
    actual.disconnect();
  }

  actualizarEstado("disconnected");
}

export function suscribirSolicitudesRealtime(
  handlers: SolicitudesRealtimeHandlers,
): () => void {
  inicializarListeners();
  suscriptores.add(handlers);

  habilitado =
    AppState.currentState === "active" || AppState.currentState === "unknown";
  conectar();

  handlers.onEstado?.(estado);
  if (ultimoContador !== null) {
    handlers.onContador?.(ultimoContador);
  }

  return () => {
    suscriptores.delete(handlers);
    if (suscriptores.size === 0) {
      habilitado = false;
      desconectar();
    }
  };
}

export function getSolicitudesRealtimeEstado(): SolicitudesRealtimeEstado {
  return estado;
}

export function getUltimoContadorSolicitudes(): number | null {
  return ultimoContador;
}
