import { Platform, DeviceEventEmitter, NativeModules } from "react-native";
import Config from "react-native-config";
import { clearAuthToken, ensureAuthToken } from "./authSession";
import {
  clearApiCache,
  createCachedResponse,
  getCacheGeneration,
  getCachePolicy,
  invalidateApiCache,
  readCacheEntry,
  writeCacheEntry,
} from "./apiCache";

const RENDER_BACKEND_URL = "https://api.expertoya.com.ar";

const normalizeUrl = (url: string): string => url.trim().replace(/\/+$/, "");

const getBaseApiUrl = (): string => {
  if (Platform.OS === "web") {
    const webEnvUrl =
      typeof process !== "undefined"
        ? process.env?.API_URL || process.env?.VITE_API_URL
        : undefined;
    if (typeof webEnvUrl === "string" && webEnvUrl.trim().length > 0) {
      return normalizeUrl(webEnvUrl);
    }
    if (typeof window !== "undefined" && window.location) {
      if (
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
      ) {
        return "http://localhost:3000";
      }
      return `http://${window.location.hostname}:3000`;
    }
    return "http://localhost:3000";
  }

  if (typeof Config.API_URL === "string" && Config.API_URL.trim().length > 0) {
    return normalizeUrl(Config.API_URL);
  }

  const scriptURL: string | undefined = NativeModules.SourceCode?.scriptURL;
  if (scriptURL) {
    const match = scriptURL.match(/^https?:\/\/([^:/]+)/);
    const hostIp = match?.[1];
    if (hostIp && hostIp !== "localhost" && hostIp !== "127.0.0.1") {
      return `http://${hostIp}:3000`;
    }
  }
  return RENDER_BACKEND_URL;
};

export const API_URL = getBaseApiUrl();

interface ApiOptions extends RequestInit {
  useToken?: boolean;
  /** Fuerza la red e ignora la caché HTTP para este GET. */
  bypassCache?: boolean;
}

const DEFAULT_TIMEOUT_MS = 18_000;
const inFlightGetRequests = new Map<string, Promise<Response>>();

const isFormDataBody = (body: BodyInit | null | undefined): boolean =>
  typeof FormData !== "undefined" && body instanceof FormData;

const isLongRunningEndpoint = (endpoint: string): boolean =>
  endpoint.startsWith("/api/ia/") ||
  /\/adjunto(?:\?|$)/.test(endpoint) ||
  /\/foto(?:\?|$)/.test(endpoint);

const buildRequestConfig = async (
  endpoint: string,
  options: ApiOptions,
): Promise<{ config: RequestInit; timeoutController: AbortController | null }> => {
  const { useToken = true, headers, ...restOptions } = options;

  const defaultHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (useToken) {
    const token = await ensureAuthToken();
    if (token) {
      defaultHeaders["Authorization"] = `Bearer ${token}`;
    }
  }

  const isFormData = isFormDataBody(options.body);
  if (isFormData) {
    delete defaultHeaders["Content-Type"];
  }

  // No abortar uploads/multimedia ni requests que ya traen su propio signal
  // (por ejemplo, generación de IA cancelable por el usuario).
  const canUseTimeout =
    !isFormData && !options.signal && !isLongRunningEndpoint(endpoint);
  const timeoutController = canUseTimeout ? new AbortController() : null;

  const config: RequestInit = {
    ...restOptions,
    headers: {
      ...defaultHeaders,
      ...(headers as Record<string, string>),
    },
  };

  if (timeoutController) {
    config.signal = timeoutController.signal;
  }

  return { config, timeoutController };
};

const performFetch = async (
  endpoint: string,
  options: ApiOptions,
): Promise<Response> => {
  const { config, timeoutController } = await buildRequestConfig(
    endpoint,
    options,
  );

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  if (timeoutController) {
    timeoutId = setTimeout(() => timeoutController.abort(), DEFAULT_TIMEOUT_MS);
  }

  try {
    const response = await fetch(`${API_URL}${endpoint}`, config);

    if (response.status === 401) {
      clearAuthToken();
      inFlightGetRequests.clear();
      void clearApiCache();
      DeviceEventEmitter.emit("onUnauthorized");
    }

    return response;
  } catch (error) {
    if (timeoutController?.signal.aborted) {
      const timeoutError = new Error(
        `Tiempo de espera agotado (${DEFAULT_TIMEOUT_MS} ms) al llamar ${endpoint}`,
      );
      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

const cacheResponseIfPossible = (
  response: Response,
  cacheKey: string,
  policy: ReturnType<typeof getCachePolicy>,
  generation: number,
): void => {
  if (!policy || !response.ok) return;

  let clone: Response;
  try {
    clone = response.clone();
  } catch {
    return;
  }

  void clone
    .text()
    .then((text) => {
      if (!text) return;
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        return;
      }
      writeCacheEntry(cacheKey, data, response.status, policy, generation);
    })
    .catch(() => {});
};

const loadFromNetwork = async (
  endpoint: string,
  options: ApiOptions,
  cacheKey: string,
  policy: ReturnType<typeof getCachePolicy>,
): Promise<Response> => {
  const generation = getCacheGeneration();
  const response = await performFetch(endpoint, options);
  cacheResponseIfPossible(response, cacheKey, policy, generation);
  return response;
};

const dedupeGet = (
  endpoint: string,
  options: ApiOptions,
  cacheKey: string,
  policy: ReturnType<typeof getCachePolicy>,
): Promise<Response> => {
  const pending = inFlightGetRequests.get(cacheKey);
  if (pending) {
    // Cada consumidor recibe su propio clone para que nadie se quede con un
    // body ya leído.
    return pending.then((response) => response.clone());
  }

  const request = loadFromNetwork(endpoint, options, cacheKey, policy);
  inFlightGetRequests.set(cacheKey, request);

  const cleanup = () => {
    if (inFlightGetRequests.get(cacheKey) === request) {
      inFlightGetRequests.delete(cacheKey);
    }
  };
  request.then(cleanup, cleanup);

  return request.then((response) => response.clone());
};

export const apiClient = async (endpoint: string, options: ApiOptions = {}) => {
  const { bypassCache = false, ...requestOptions } = options;
  const method = (requestOptions.method ?? "GET").toUpperCase();
  const isGet = method === "GET";
  const cacheKey = `${method}:${endpoint}`;
  const policy =
    isGet && !bypassCache ? getCachePolicy(endpoint) : null;

  // Instrumentación solo en desarrollo: no añade overhead en release ni
  // registra tokens, headers ni cuerpos de request/response.
  const devStartedAt = __DEV__ ? Date.now() : 0;

  try {
    if (isGet) {
      if (policy) {
        const cached = await readCacheEntry(cacheKey, Boolean(policy.persist));
        if (cached) {
          const now = Date.now();

          // Dato fresco: responder sin red.
          if (now < cached.expiresAt) {
            return createCachedResponse(cached);
          }

          // Dato stale: responder ya y revalidar en segundo plano.
          if (now < cached.staleUntil) {
            void dedupeGet(endpoint, requestOptions, cacheKey, policy).catch(
              () => {},
            );
            return createCachedResponse(cached);
          }
        }
      }

      return dedupeGet(endpoint, requestOptions, cacheKey, policy);
    }

    const response = await performFetch(endpoint, requestOptions);

    if (response.ok) {
      // Una mutación puede afectar listas, perfiles o catálogos. La invalidación
      // incrementa la generación para que requests GET en vuelo no escriban
      // datos viejos en caché.
      inFlightGetRequests.clear();
      void invalidateApiCache(endpoint);
    }

    return response;
  } finally {
    if (__DEV__) {
      const path = endpoint.split("?")[0];
      const duration = Date.now() - devStartedAt;
      console.log(`[api] ${method} ${path} ${duration}ms`);
    }
  }
};

/**
 * Limpia toda la caché y las deduplicaciones en vuelo. Se usa en logout y
 * ante un 401 para no filtrar datos entre sesiones.
 */
export const clearApiRuntimeCache = async (): Promise<void> => {
  inFlightGetRequests.clear();
  await clearApiCache();
};
