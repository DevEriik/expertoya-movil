import { useLocationContext } from "@/context/LocationContext";

export {
  LOCATION_TTL_MS,
  getLocationPermissionSilently,
  requestLocationPermission,
} from "@/context/LocationContext";
export type {
  GetCurrentLocationOptions,
  LocationCoords,
  LocationPermissionStatus,
  UseLocationResult,
} from "@/context/LocationContext";

/**
 * Hook de compatibilidad: todas las pantallas consumen el mismo estado global
 * del LocationProvider en lugar de mantener una instancia de ubicación aislada.
 */
export function useLocation() {
  return useLocationContext();
}
