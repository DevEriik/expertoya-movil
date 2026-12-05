import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { PermissionsAndroid, Platform } from "react-native";
import Geolocation from "react-native-geolocation-service";

import { getToken, saveToken } from "@/utils/secureStore";

export type LocationPermissionStatus = "granted" | "denied" | "undetermined";

export interface LocationCoords {
  lat: number;
  lng: number;
}

export interface GetCurrentLocationOptions {
  /**
   * Si el permiso todavía no está concedido, solicita el diálogo del sistema.
   * Las cargas silenciosas deben pasar `false` para no interrumpir al usuario.
   * Por compatibilidad, el valor por defecto es `true`.
   */
  requestPermission?: boolean;
  /**
   * Ignora la caché aunque el último fix siga vigente. Se usa cuando el usuario
   * dispara explícitamente una acción de GPS.
   */
  forceRefresh?: boolean;
}

export interface UseLocationResult {
  coords: LocationCoords | null;
  permission: LocationPermissionStatus | null;
  loading: boolean;
  error: string | null;
  hasPermission: boolean;
  timestamp: number | null;
  isFresh: boolean;
  requestPermission: () => Promise<LocationPermissionStatus>;
  getCurrentLocation: (
    options?: GetCurrentLocationOptions,
  ) => Promise<LocationCoords | null>;
}

// Los últimos 5 minutos de un fix se consideran válidos. Pasado ese TTL se
// devuelve igualmente el último valor disponible y se refresca en segundo plano.
export const LOCATION_TTL_MS = 5 * 60 * 1000;

const PERMISSION_STORAGE_KEY = "location_permission_state";

async function getPermissionHint(): Promise<LocationPermissionStatus | null> {
  const stored = await getToken(PERMISSION_STORAGE_KEY);
  if (
    stored === "granted" ||
    stored === "denied" ||
    stored === "undetermined"
  ) {
    return stored;
  }
  return null;
}

export async function requestLocationPermission(): Promise<LocationPermissionStatus> {
  if (Platform.OS === "web") {
    return typeof navigator !== "undefined" && "geolocation" in navigator
      ? "granted"
      : "denied";
  }

  if (Platform.OS === "android") {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED
      ? "granted"
      : "denied";
  }

  const auth = await Geolocation.requestAuthorization("whenInUse");
  return auth === "granted" ? "granted" : "denied";
}

/**
 * Consulta el estado del permiso sin abrir ningún diálogo del sistema.
 * En Android se consulta directamente al SO; en web se usa la Permissions API.
 * En iOS no existe una API pública sin prompt, así que se usa la última
 * decisión persistida por la app.
 */
export async function getLocationPermissionSilently(): Promise<LocationPermissionStatus> {
  if (Platform.OS === "web") {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return "denied";
    }

    try {
      if (navigator.permissions?.query) {
        const result = await navigator.permissions.query({
          name: "geolocation" as PermissionName,
        });
        if (result.state === "granted") return "granted";
        if (result.state === "denied") return "denied";
        return "undetermined";
      }
    } catch {
      // Algunos navegadores no permiten consultar geolocation; usamos la pista.
    }

    return (await getPermissionHint()) ?? "undetermined";
  }

  let androidCheckSucceeded = false;

  if (Platform.OS === "android") {
    try {
      const fine = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (fine) return "granted";

      const coarse = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      );
      if (coarse) return "granted";

      androidCheckSucceeded = true;
    } catch {
      // Si el check nativo falla, caemos a la pista persistida.
    }
  }

  const hint = await getPermissionHint();

  // Si antes estaba concedido pero el SO ya no lo reporta, fue revocado.
  if (androidCheckSucceeded && hint === "granted") {
    return "denied";
  }

  if (hint === "granted" || hint === "denied") {
    return hint;
  }

  return "undetermined";
}

async function getDevicePosition(): Promise<LocationCoords> {
  if (Platform.OS === "web") {
    const position = await new Promise<GeolocationPosition>(
      (resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 15000,
          maximumAge: 10000,
        });
      },
    );

    return {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
    };
  }

  const position = await new Promise<Geolocation.GeoPosition>(
    (resolve, reject) => {
      Geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 10000,
      });
    },
  );

  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
  };
}

function isPermissionDenied(error: unknown): boolean {
  const code = (error as { code?: number } | null)?.code;
  return code === 1;
}

function isCacheFresh(timestamp: number | null): boolean {
  return timestamp !== null && Date.now() - timestamp < LOCATION_TTL_MS;
}

const LocationContext = createContext<UseLocationResult | undefined>(undefined);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [coords, setCoords] = useState<LocationCoords | null>(null);
  const [timestamp, setTimestamp] = useState<number | null>(null);
  const [permission, setPermission] =
    useState<LocationPermissionStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coordsRef = useRef<LocationCoords | null>(null);
  const timestampRef = useRef<number | null>(null);
  const permissionRef = useRef<LocationPermissionStatus | null>(null);
  const inFlightRef = useRef<Promise<LocationCoords> | null>(null);

  const applyPermission = useCallback((status: LocationPermissionStatus) => {
    if (permissionRef.current === status) return;

    permissionRef.current = status;
    setPermission(status);

    if (status !== "undetermined") {
      void saveToken(PERMISSION_STORAGE_KEY, status);
    }
  }, []);

  const applyFix = useCallback((next: LocationCoords) => {
    const now = Date.now();
    coordsRef.current = next;
    timestampRef.current = now;
    setCoords(next);
    setTimestamp(now);
  }, []);

  const requestPermission = useCallback(async () => {
    setError(null);
    const status = await requestLocationPermission();
    applyPermission(status);
    return status;
  }, [applyPermission]);

  // Single-flight: Home, Search y cualquier otra pantalla comparten la misma
  // consulta al GPS en lugar de abrir varias en paralelo.
  const startFix = useCallback(() => {
    if (inFlightRef.current) return inFlightRef.current;

    const task = getDevicePosition()
      .then((next) => {
        applyFix(next);
        setError(null);
        return next;
      })
      .catch((err) => {
        if (isPermissionDenied(err)) {
          applyPermission("denied");
        }
        throw err;
      });

    let promise: Promise<LocationCoords>;
    promise = task.finally(() => {
      if (inFlightRef.current === promise) {
        inFlightRef.current = null;
      }
    });

    inFlightRef.current = promise;
    return promise;
  }, [applyFix, applyPermission]);

  const getCurrentLocation = useCallback(
    async (options: GetCurrentLocationOptions = {}) => {
      const {
        requestPermission: shouldRequestPermission = true,
        forceRefresh = false,
      } = options;

      setError(null);

      // Dentro del TTL se responde al instante, sin tocar el GPS.
      if (!forceRefresh && isCacheFresh(timestampRef.current)) {
        return coordsRef.current;
      }

      const staleCoords = coordsRef.current;

      let currentPermission = permissionRef.current;
      if (currentPermission !== "granted") {
        if (shouldRequestPermission) {
          currentPermission = await requestLocationPermission();
          applyPermission(currentPermission);
        } else {
          currentPermission = await getLocationPermissionSilently();
          applyPermission(currentPermission);
        }
      }

      if (currentPermission !== "granted") {
        if (shouldRequestPermission) {
          setError("Permiso de ubicación denegado");
        }
        return null;
      }

      // Fix vencido: devolvemos lo último conocido y refrescamos sin bloquear.
      if (!forceRefresh && staleCoords) {
        void startFix().catch(() => {});
        return staleCoords;
      }

      setLoading(true);
      try {
        return await startFix();
      } catch (err: any) {
        if (isPermissionDenied(err)) {
          applyPermission("denied");
        }
        setError(err?.message || "Error al obtener ubicación");
        return staleCoords;
      } finally {
        setLoading(false);
      }
    },
    [applyPermission, startFix],
  );

  const isFresh = isCacheFresh(timestamp);

  const value = useMemo<UseLocationResult>(
    () => ({
      coords,
      permission,
      loading,
      error,
      hasPermission: permission === "granted",
      timestamp,
      isFresh,
      requestPermission,
      getCurrentLocation,
    }),
    [
      coords,
      permission,
      loading,
      error,
      timestamp,
      isFresh,
      requestPermission,
      getCurrentLocation,
    ],
  );

  return (
    <LocationContext.Provider value={value}>
      {children}
    </LocationContext.Provider>
  );
};

export function useLocationContext(): UseLocationResult {
  const context = useContext(LocationContext);

  if (!context) {
    throw new Error("useLocation debe usarse dentro de LocationProvider");
  }

  return context;
}
