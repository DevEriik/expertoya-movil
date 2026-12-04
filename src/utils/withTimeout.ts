/**
 * Resuelve con `fallback` si la promesa no termina dentro de `ms`.
 *
 * Se usa en el bootstrap para que una lectura lenta de Keychain/AsyncStorage
 * nunca deje el splash nativo visible indefinidamente.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  return Promise.race([
    promise,
    new Promise<T>((resolve) => {
      timeoutId = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
}
