import type { AppAlertVariant } from '@/components/AppAlertModal';
import { API_URL as BASE_API_URL } from '@/utils/api';
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

export interface DiagnosticoAlertState {
  visible: boolean;
  variant: AppAlertVariant;
  icon?: string;
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimaryPress?: () => void;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
}

type ImagePickerAsset = import('@/utils/mediaPicker').ImagePickerAsset;
type ImagePickerModule = typeof import('@/utils/mediaPicker').ImagePicker;

// Carga el picker nativo recién cuando el usuario adjunta una imagen, para no
// arrastrar react-native-image-picker/@react-native-documents/picker al Home.
function loadImagePicker(): ImagePickerModule {
  return require('@/utils/mediaPicker').ImagePicker;
}

function enviarMultipart(url: string, formData: FormData) {
  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.timeout = 90000;
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error("Network request failed"));
    xhr.ontimeout = () => reject(new Error("Tiempo de espera agotado"));
    xhr.send(formData as any);
  });
}

export const useDiagnosticoIA = () => {
  const [promptText, setPromptText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [oficios, setOficios] = useState<string[]>([]);
  const [imagenSeleccionada, setImagenSeleccionada] =
    useState<ImagePickerAsset | null>(null);
  const [alertState, setAlertState] = useState<DiagnosticoAlertState | null>(
    null,
  );

  const dismissAlert = useCallback(() => setAlertState(null), []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    loadImagePicker()
      .getPendingResultAsync()
      .then((result) => {
        if (
          result &&
          "assets" in result &&
          !result.canceled &&
          result.assets?.length
        ) {
          setImagenSeleccionada(result.assets[0]);
        }
      })
      .catch(() => {});
  }, []);

  const handleMicPress = () => {
    if (isListening) {
      setIsListening(false);
      return;
    }
    setIsListening(true);
    setAlertState({
      visible: true,
      variant: "info",
      icon: "mic-outline",
      title: "Dictado por Voz",
      message:
        "Escuchando tu consulta... Di lo que necesitas y lo transcribiremos en el campo de texto.",
      secondaryLabel: "Cancelar",
      onSecondaryPress: () => {
        setIsListening(false);
        dismissAlert();
      },
      primaryLabel: "Insertar ejemplo",
      onPrimaryPress: () => {
        setPromptText("Necesito arreglar una filtración en el baño");
        setIsListening(false);
        dismissAlert();
      },
    });
  };

  const seleccionarFoto = async () => {
    const ImagePicker = loadImagePicker();
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      setAlertState({
        visible: true,
        variant: "warning",
        icon: "camera-outline",
        title: "Permiso denegado",
        message: "Necesitamos acceso a la cámara para tomar una foto.",
        primaryLabel: "Aceptar",
        onPrimaryPress: dismissAlert,
      });
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.5,
    });
    if (!result.canceled) {
      setImagenSeleccionada(result.assets[0]);
    }
  };

  const seleccionarDeGaleria = async () => {
    const ImagePicker = loadImagePicker();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.5,
    });
    if (!result.canceled) {
      setImagenSeleccionada(result.assets[0]);
    }
  };

  const quitarFoto = () => setImagenSeleccionada(null);

  const enviarConsulta = async () => {
    if (isLoading) return;
    const texto = promptText.trim();

    if (!imagenSeleccionada && !texto) {
      setAlertState({
        visible: true,
        variant: "warning",
        icon: "sparkles-outline",
        title: "Falta información",
        message: "Por favor, adjunta una foto o describe el problema.",
        primaryLabel: "Entendido",
        onPrimaryPress: dismissAlert,
      });
      return;
    }

    setIsLoading(true);
    setOficios([]);

    const API_BASE = BASE_API_URL;
    const API_URL = `${API_BASE}/api/ia/diagnostico-visual`;

    try {
      const formData = new FormData();

      if (imagenSeleccionada) {
        if (Platform.OS === "web") {
          const blob = await (await fetch(imagenSeleccionada.uri)).blob();
          formData.append("imagen", blob, "diagnostico.jpg");
        } else {
          formData.append("imagen", {
            uri: imagenSeleccionada.uri,
            name: "diagnostico.jpg",
            type: imagenSeleccionada.mimeType ?? "image/jpeg",
          } as any);
        }
      }

      if (texto) {
        formData.append("descripcion", texto);
      }

      const { status, data } = await enviarMultipart(API_URL, formData);

      if (status < 200 || status >= 300) {
        setAlertState({
          visible: true,
          variant: "warning",
          icon: "sparkles-outline",
          title: "Diagnóstico IA",
          message:
            data?.error ||
            data?.message ||
            `No pudimos procesar la solicitud (código ${status}).`,
          primaryLabel: "Entendido",
          onPrimaryPress: dismissAlert,
        });
      } else {
        setOficios(data?.oficios_sugeridos ?? []);
      }
    } catch (error) {
      console.error("Error de red:", error);
      setAlertState({
        visible: true,
        variant: "danger",
        icon: "cloud-offline-outline",
        title: "Error de conexión",
        message:
          "No pudimos conectar con el servidor. Verifica tu conexión e intenta nuevamente.",
        primaryLabel: "Aceptar",
        onPrimaryPress: dismissAlert,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return {
    promptText,
    setPromptText,
    isListening,
    isLoading,
    oficios,
    imagenSeleccionada,
    handleMicPress,
    seleccionarFoto,
    seleccionarDeGaleria,
    quitarFoto,
    enviarConsulta,
    alertState,
    dismissAlert,
  };
};
