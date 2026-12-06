import { useEffect, useRef } from "react";
import {
  suscribirSolicitudesRealtime,
  type SolicitudesRealtimeEstado,
} from "@/utils/solicitudesRealtime";

interface Handlers {
  onContador?: (pendientes: number) => void;
  onCambio?: () => void;
  onCambioCliente?: () => void;
  onPago?: () => void;
  onEstado?: (estado: SolicitudesRealtimeEstado) => void;
  /** Evita abrir el socket cuando la pantalla no lo necesita. */
  enabled?: boolean;
}

/**
 * Suscribe la pantalla al socket único de solicitudes.
 *
 * Todas las pantallas comparten la misma conexión (ver
 * `utils/solicitudesRealtime`): no se abre un socket por componente.
 */
export const useSolicitudesRealtime = ({
  onContador,
  onCambio,
  onCambioCliente,
  onPago,
  onEstado,
  enabled = true,
}: Handlers) => {
  const handlers = useRef({
    onContador,
    onCambio,
    onCambioCliente,
    onPago,
    onEstado,
  });
  handlers.current = {
    onContador,
    onCambio,
    onCambioCliente,
    onPago,
    onEstado,
  };

  useEffect(() => {
    if (!enabled) return;

    return suscribirSolicitudesRealtime({
      onContador: (pendientes) => handlers.current.onContador?.(pendientes),
      onCambio: () => handlers.current.onCambio?.(),
      onCambioCliente: () => handlers.current.onCambioCliente?.(),
      onPago: () => handlers.current.onPago?.(),
      onEstado: (estado) => handlers.current.onEstado?.(estado),
    });
  }, [enabled]);
};
