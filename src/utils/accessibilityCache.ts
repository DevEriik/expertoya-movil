import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AccessibilitySettings } from "@/context/AccessibilityContext";

/**
 * Caché rápida de accesibilidad.
 *
 * Las preferencias no son sensibles y se leen de AsyncStorage antes de montar
 * la navegación, para aplicar el tema sin el flash de claro/oscuro. Keychain
 * queda como fallback de instalaciones anteriores.
 */
const ACCESSIBILITY_CACHE_KEY = "@expertoya:accessibility-settings";

export async function getCachedAccessibilitySettings(): Promise<AccessibilitySettings | null> {
  try {
    const raw = await AsyncStorage.getItem(ACCESSIBILITY_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as AccessibilitySettings;
    if (!parsed || typeof parsed !== "object") return null;

    return parsed;
  } catch {
    return null;
  }
}

export async function saveCachedAccessibilitySettings(
  settings: AccessibilitySettings,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      ACCESSIBILITY_CACHE_KEY,
      JSON.stringify(settings),
    );
  } catch {
    // Si falla la caché rápida, Keychain sigue siendo la fuente persistente.
  }
}
