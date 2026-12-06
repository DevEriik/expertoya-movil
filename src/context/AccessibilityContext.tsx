import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import { AppThemePalette, getThemeColors } from "../constants/theme";
import {
  getCachedAccessibilitySettings,
  saveCachedAccessibilitySettings,
} from "../utils/accessibilityCache";
import { getToken, saveToken } from "../utils/secureStore";
import { withTimeout } from "../utils/withTimeout";

export type TextSize = "Small" | "Medium" | "Large";

export interface AccessibilitySettings {
  isDarkMode: boolean;
  highContrast: boolean;
  textSize: TextSize;
  voiceDictation: boolean;
}

export interface AccessibilityContextData {
  isDarkMode: boolean;
  setIsDarkMode: (val: boolean) => void;
  highContrast: boolean;
  setHighContrast: (val: boolean) => void;
  textSize: TextSize;
  setTextSize: (val: TextSize) => void;
  textScale: number;
  scaleFont: (size: number) => number;
  voiceDictation: boolean;
  setVoiceDictation: (val: boolean) => void;
  colors: AppThemePalette;
  isLoading: boolean;
  resetSettings: () => Promise<void>;
}

const STORAGE_KEY = "accessibility_settings";
const SETTINGS_READ_TIMEOUT_MS = 1_500;

const TEXT_SCALE_MAP: Record<TextSize, number> = {
  Small: 0.85,
  Medium: 1.0,
  Large: 1.25,
};

export const AccessibilityContext = createContext<AccessibilityContextData | null>(
  null
);

export const AccessibilityProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const systemScheme = useColorScheme();

  const [isDarkMode, setIsDarkModeState] = useState<boolean>(
    systemScheme === "dark"
  );
  const [highContrast, setHighContrastState] = useState<boolean>(false);
  const [textSize, setTextSizeState] = useState<TextSize>("Medium");
  const [voiceDictation, setVoiceDictationState] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    const applySettings = (parsed: Partial<AccessibilitySettings>) => {
      if (typeof parsed.isDarkMode === "boolean") {
        setIsDarkModeState(parsed.isDarkMode);
      } else {
        setIsDarkModeState(systemScheme === "dark");
      }
      if (typeof parsed.highContrast === "boolean") {
        setHighContrastState(parsed.highContrast);
      }
      if (
        parsed.textSize === "Small" ||
        parsed.textSize === "Medium" ||
        parsed.textSize === "Large"
      ) {
        setTextSizeState(parsed.textSize);
      }
      if (typeof parsed.voiceDictation === "boolean") {
        setVoiceDictationState(parsed.voiceDictation);
      }
    };

    const loadSettings = async () => {
      try {
        // Caché rápida primero para aplicar el tema antes del primer paint.
        const cached = await withTimeout(
          getCachedAccessibilitySettings(),
          SETTINGS_READ_TIMEOUT_MS,
          null,
        );

        let parsed: Partial<AccessibilitySettings> | null = cached;

        // Migración: instalaciones viejas solo tenían Keychain.
        if (!parsed) {
          const stored = await withTimeout(
            getToken(STORAGE_KEY),
            SETTINGS_READ_TIMEOUT_MS,
            null,
          );
          if (stored) {
            parsed = JSON.parse(stored) as Partial<AccessibilitySettings>;
            if (parsed) {
              void saveCachedAccessibilitySettings(
                parsed as AccessibilitySettings,
              );
            }
          }
        }

        if (!isMounted) return;

        if (parsed) {
          applySettings(parsed);
        } else {
          setIsDarkModeState(systemScheme === "dark");
        }
      } catch (error) {
        console.error("Error al cargar configuraciones de accesibilidad:", error);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadSettings();

    return () => {
      isMounted = false;
    };
  }, [systemScheme]);

  const persistSettings = useCallback(
    async (newSettings: AccessibilitySettings) => {
      try {
        await Promise.all([
          saveCachedAccessibilitySettings(newSettings),
          saveToken(STORAGE_KEY, JSON.stringify(newSettings)),
        ]);
      } catch (error) {
        console.error("Error al guardar accesibilidad:", error);
      }
    },
    []
  );

  const setIsDarkMode = useCallback(
    (val: boolean) => {
      setIsDarkModeState(val);
      persistSettings({
        isDarkMode: val,
        highContrast,
        textSize,
        voiceDictation,
      });
    },
    [highContrast, textSize, voiceDictation, persistSettings]
  );

  const setHighContrast = useCallback(
    (val: boolean) => {
      setHighContrastState(val);
      persistSettings({
        isDarkMode,
        highContrast: val,
        textSize,
        voiceDictation,
      });
    },
    [isDarkMode, textSize, voiceDictation, persistSettings]
  );

  const setTextSize = useCallback(
    (val: TextSize) => {
      setTextSizeState(val);
      persistSettings({
        isDarkMode,
        highContrast,
        textSize: val,
        voiceDictation,
      });
    },
    [isDarkMode, highContrast, voiceDictation, persistSettings]
  );

  const setVoiceDictation = useCallback(
    (val: boolean) => {
      setVoiceDictationState(val);
      persistSettings({
        isDarkMode,
        highContrast,
        textSize,
        voiceDictation: val,
      });
    },
    [isDarkMode, highContrast, textSize, persistSettings]
  );

  const resetSettings = useCallback(async () => {
    const defaults: AccessibilitySettings = {
      isDarkMode: systemScheme === "dark",
      highContrast: false,
      textSize: "Medium",
      voiceDictation: false,
    };
    setIsDarkModeState(defaults.isDarkMode);
    setHighContrastState(defaults.highContrast);
    setTextSizeState(defaults.textSize);
    setVoiceDictationState(defaults.voiceDictation);
    await persistSettings(defaults);
  }, [systemScheme, persistSettings]);

  const textScale = useMemo(() => TEXT_SCALE_MAP[textSize] ?? 1.0, [textSize]);

  const scaleFont = useCallback(
    (size: number) => Math.round(size * textScale),
    [textScale]
  );

  const colors = useMemo(
    () => getThemeColors(isDarkMode, highContrast),
    [isDarkMode, highContrast]
  );

  const value = useMemo(
    () => ({
      isDarkMode,
      setIsDarkMode,
      highContrast,
      setHighContrast,
      textSize,
      setTextSize,
      textScale,
      scaleFont,
      voiceDictation,
      setVoiceDictation,
      colors,
      isLoading,
      resetSettings,
    }),
    [
      isDarkMode,
      setIsDarkMode,
      highContrast,
      setHighContrast,
      textSize,
      setTextSize,
      textScale,
      scaleFont,
      voiceDictation,
      setVoiceDictation,
      colors,
      isLoading,
      resetSettings,
    ]
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
};

export const useAccessibility = () => {
  const context = useContext(AccessibilityContext);
  if (!context) {
    throw new Error(
      "useAccessibility debe ser utilizado dentro de un AccessibilityProvider"
    );
  }
  return context;
};
