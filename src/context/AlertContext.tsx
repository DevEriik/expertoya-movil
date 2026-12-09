import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { Alert as RNAlert } from "react-native";

import AppAlertModal, {
  type AppAlertButton,
  type AppAlertVariant,
} from "@/components/AppAlertModal";


export interface AppAlertOptions {
  variant?: AppAlertVariant;
  icon?: string;
  cancelable?: boolean;
}

interface AlertState {
  visible: boolean;
  title: string;
  message: string;
  variant: AppAlertVariant;
  icon?: string;
  buttons?: AppAlertButton[];
  cancelable: boolean;
}

interface AlertContextValue {
  showAlert: (
    title: string,
    message?: string,
    buttons?: AppAlertButton[],
    options?: AppAlertOptions,
  ) => void;
  hideAlert: () => void;
}

const INITIAL_STATE: AlertState = {
  visible: false,
  title: "",
  message: "",
  variant: "info",
  cancelable: true,
};

function inferVariant(
  title: string,
  message: string,
  buttons?: AppAlertButton[],
): AppAlertVariant {
  if (buttons?.some((b) => b.style === "destructive")) {
    return "danger";
  }
  const text = `${title} ${message}`.toLowerCase();
  if (
    /error|fall[óo]|rechazad|denegad|bloquead|inv[áa]lid|no se pudo|no pudimos|elimin/i.test(
      text,
    )
  ) {
    return "danger";
  }
  if (
    /[ée]xito|listo|liberado|enviada|enviado|guardad|confirmad|actualizad|registrad|activad/i.test(
      text,
    )
  ) {
    return "success";
  }
  if (
    /atenci[óo]n|advertencia|permiso|l[íi]mite|cerrado|requerido|cuidado|aviso|pendiente/i.test(
      text,
    )
  ) {
    return "warning";
  }
  return "info";
}

const AlertContext = createContext<AlertContextValue | null>(null);

let globalShowAlert:
  | ((
      title: string,
      message?: string,
      buttons?: AppAlertButton[],
      options?: AppAlertOptions,
    ) => void)
  | null = null;

/**
 * Reemplazo directo y tematizado de AppAlert.alert de React Native.
 * Puede invocarse desde componentes o hooks/utilidades fuera del árbol React.
 */
export const AppAlert = {
  alert(
    title: string,
    message?: string,
    buttons?: AppAlertButton[],
    options?: AppAlertOptions,
  ) {
    if (globalShowAlert) {
      globalShowAlert(title, message, buttons, options);
      return;
    }
    RNAlert.alert(title, message, buttons as any, options);
  },
};

export function AlertProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AlertState>(INITIAL_STATE);

  const hideAlert = useCallback(() => {
    setState((prev) => ({ ...prev, visible: false }));
  }, []);

  const showAlert = useCallback(
    (
      title: string,
      message = "",
      buttons?: AppAlertButton[],
      options?: AppAlertOptions,
    ) => {
      const variant = options?.variant ?? inferVariant(title, message, buttons);
      const wrappedButtons =
        buttons && buttons.length > 0
          ? buttons.map((btn) => ({
              ...btn,
              onPress: () => {
                setState((prev) => ({ ...prev, visible: false }));
                btn.onPress?.();
              },
            }))
          : undefined;

      setState({
        visible: true,
        title,
        message,
        variant,
        icon: options?.icon,
        buttons: wrappedButtons,
        cancelable: options?.cancelable ?? true,
      });
    },
    [],
  );

  useEffect(() => {
    globalShowAlert = showAlert;
    return () => {
      if (globalShowAlert === showAlert) {
        globalShowAlert = null;
      }
    };
  }, [showAlert]);

  return (
    <AlertContext.Provider value={{ showAlert, hideAlert }}>
      {children}
      <AppAlertModal
        visible={state.visible}
        variant={state.variant}
        icon={state.icon}
        title={state.title}
        message={state.message}
        buttons={state.buttons}
        onPrimaryPress={hideAlert}
        onClose={state.cancelable ? hideAlert : () => {}}
      />
    </AlertContext.Provider>
  );
}

export function useAppAlert(): AlertContextValue {
  const ctx = useContext(AlertContext);
  if (!ctx) {
    return {
      showAlert: AppAlert.alert,
      hideAlert: () => {},
    };
  }
  return ctx;
}
