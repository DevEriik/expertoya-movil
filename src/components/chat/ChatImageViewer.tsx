import { Ionicons } from "@/components/ui/VectorIcons";
import { renderPortal } from "@/utils/portal";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

type ImageStatus = "loading" | "loaded" | "error";

interface ChatImageViewerProps {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
}

const HORIZONTAL_PADDING = 16;
const VERTICAL_CHROME = 160;

/**
 * Visor de imágenes adjuntas del chat.
 *
 * Usa dimensiones explícitas calculadas con `useWindowDimensions` en lugar de
 * porcentajes dentro de contenedores sin tamaño definido. En Yoga, un
 * `width: "100%"` cuyo padre no tiene ancho definido termina en 0 px, que era
 * la causa de que la imagen solo apareciera al pulsar "Zoom 2x".
 */
export function ChatImageViewer({
  visible,
  uri,
  onClose,
}: ChatImageViewerProps) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  const [status, setStatus] = useState<ImageStatus>("loading");
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const maxWidth = Math.max(120, screenWidth - HORIZONTAL_PADDING * 2);
  const maxHeight = Math.max(120, screenHeight - VERTICAL_CHROME);

  const baseSize = useMemo(() => {
    if (!aspectRatio || !Number.isFinite(aspectRatio)) {
      return { width: maxWidth, height: maxHeight };
    }

    const width = Math.min(maxWidth, maxHeight * aspectRatio);
    return { width, height: width / aspectRatio };
  }, [aspectRatio, maxHeight, maxWidth]);

  const displaySize = zoomed
    ? { width: baseSize.width * 2, height: baseSize.height * 2 }
    : baseSize;

  const handleClose = useCallback(() => {
    setZoomed(false);
    onClose();
  }, [onClose]);

  const toggleZoom = useCallback(() => {
    setZoomed((previous) => !previous);
  }, []);

  const retry = useCallback(() => {
    setStatus("loading");
    setAspectRatio(null);
    setReloadKey((key) => key + 1);
  }, []);

  // Reinicia el estado en cada apertura, cambio de foto o reintento.
  useEffect(() => {
    setZoomed(false);
    setStatus("loading");
    setAspectRatio(null);
  }, [uri, visible, reloadKey]);

  // Obtiene la proporción real para ajustar la imagen sin deformarla.
  useEffect(() => {
    if (!visible || !uri) return;

    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (cancelled || width <= 0 || height <= 0) return;
        setAspectRatio(width / height);
      },
      () => {
        // Si falla, `onLoad` puede recuperar las dimensiones al renderizar.
        if (cancelled) return;
      },
    );

    return () => {
      cancelled = true;
    };
  }, [uri, visible, reloadKey]);

  // Cierre con Escape y bloqueo del scroll de fondo en web.
  useEffect(() => {
    if (Platform.OS !== "web" || !visible) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleClose, visible]);

  useEffect(() => {
    if (Platform.OS !== "web" || !visible) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [visible]);

  const handleNativeImageLoad = useCallback((event: any) => {
    setStatus("loaded");
    const source = event?.nativeEvent?.source;
    if (source?.width > 0 && source?.height > 0) {
      setAspectRatio((previous) => previous ?? source.width / source.height);
    }
  }, []);

  const handleWebImageLoad = useCallback(
    (event: React.SyntheticEvent<HTMLImageElement>) => {
      setStatus("loaded");
      const image = event.currentTarget;
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        setAspectRatio(
          (previous) => previous ?? image.naturalWidth / image.naturalHeight,
        );
      }
    },
    [],
  );

  const handleImageError = useCallback(() => {
    setStatus("error");
  }, []);

  if (!visible || !uri) return null;

  const renderNativeStatus = () => {
    if (status === "loading") {
      return (
        <View style={styles.statusOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
          <Text style={styles.statusText}>Cargando imagen...</Text>
        </View>
      );
    }

    if (status === "error") {
      return (
        <View style={styles.statusOverlay}>
          <Ionicons name="image-outline" size={42} color="#CBD5E1" />
          <Text style={styles.statusText}>No se pudo cargar la imagen.</Text>
          <TouchableOpacity
            onPress={retry}
            style={styles.retryButton}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Reintentar carga de la imagen"
          >
            <Text style={styles.retryText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return null;
  };

  const renderNativeViewer = () => (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Cerrar imagen"
        />

        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <Ionicons name="image-outline" size={16} color="#FFFFFF" />
            <Text style={styles.headerTitle} numberOfLines={1}>
              Foto adjunta
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={toggleZoom}
              style={styles.actionButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                zoomed ? "Ajustar imagen a la pantalla" : "Ampliar imagen 2x"
              }
            >
              <Ionicons
                name={zoomed ? "contract-outline" : "expand-outline"}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.actionText}>
                {zoomed ? "Ajustar" : "Zoom 2x"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleClose}
              style={[styles.actionButton, styles.closeButton]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Cerrar imagen"
            >
              <Ionicons name="close" size={20} color="#FFFFFF" />
              <Text style={[styles.actionText, styles.closeButtonText]}>
                Cerrar
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.imageArea}>
          <ScrollView
            style={styles.verticalScroll}
            contentContainerStyle={styles.verticalScrollContent}
            showsVerticalScrollIndicator={zoomed}
            showsHorizontalScrollIndicator={false}
          >
            <ScrollView
              horizontal
              style={styles.horizontalScroll}
              contentContainerStyle={styles.horizontalScrollContent}
              showsHorizontalScrollIndicator={zoomed}
              showsVerticalScrollIndicator={false}
            >
              <Pressable
                onPress={toggleZoom}
                accessibilityRole="button"
                accessibilityLabel={
                  zoomed ? "Reducir imagen" : "Ampliar imagen 2x"
                }
              >
                <Image
                  key={`${uri}-${reloadKey}`}
                  source={{ uri }}
                  style={[
                    styles.image,
                    {
                      width: displaySize.width,
                      height: displaySize.height,
                      opacity: status === "error" ? 0 : 1,
                    },
                  ]}
                  resizeMode="contain"
                  onLoadStart={() => setStatus("loading")}
                  onLoad={handleNativeImageLoad}
                  onError={handleImageError}
                />
              </Pressable>
            </ScrollView>
          </ScrollView>

          {renderNativeStatus()}
        </View>

        <View style={styles.footer}>
          <TouchableOpacity
            onPress={handleClose}
            style={styles.footerCloseButton}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Cerrar imagen"
          >
            <Ionicons name="close-circle" size={16} color="#FFFFFF" />
            <Text style={styles.footerText}>Toca aquí para cerrar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  const renderWebStatus = () => {
    if (status === "loading") {
      return (
        <div style={webStatusStyle}>
          <ActivityIndicator size="large" color="#FFFFFF" />
          <span style={{ color: "#E2E8F0", fontSize: "13.5px" }}>
            Cargando imagen...
          </span>
        </div>
      );
    }

    if (status === "error") {
      return (
        <div style={webStatusStyle} onClick={(event) => event.stopPropagation()}>
          <span style={{ color: "#E2E8F0", fontSize: "14px" }}>
            No se pudo cargar la imagen.
          </span>
          <button type="button" onClick={retry} style={webRetryButtonStyle}>
            Reintentar
          </button>
        </div>
      );
    }

    return null;
  };

  const renderWebViewer = () => (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto adjunta"
      style={webOverlayStyle}
      onClick={handleClose}
    >
      <div style={webHeaderStyle} onClick={(event) => event.stopPropagation()}>
        <div style={webHeaderTitleStyle}>
          <span aria-hidden="true">🖼️</span>
          <span>Foto adjunta</span>
        </div>

        <div style={webHeaderActionsStyle}>
          <button type="button" onClick={toggleZoom} style={webButtonStyle}>
            {zoomed ? "🔍 Ajustar" : "🔍 Zoom 2x"}
          </button>

          <button
            type="button"
            onClick={handleClose}
            style={webCloseButtonStyle}
          >
            ✕ Cerrar
          </button>
        </div>
      </div>

      <div style={webImageAreaStyle} onClick={handleClose}>
        {renderWebStatus()}

        <img
          key={`${uri}-${reloadKey}`}
          src={uri}
          alt="Adjunto del chat en pantalla completa"
          onLoad={handleWebImageLoad}
          onError={handleImageError}
          onClick={(event) => {
            event.stopPropagation();
            toggleZoom();
          }}
          style={{
            width: `${displaySize.width}px`,
            height: `${displaySize.height}px`,
            objectFit: "contain",
            borderRadius: "12px",
            boxShadow: "0 20px 45px rgba(0, 0, 0, 0.7)",
            cursor: zoomed ? "zoom-out" : "zoom-in",
            transition: "width 0.2s ease, height 0.2s ease",
            display: status === "error" ? "none" : "block",
          }}
        />
      </div>

      <div style={webFooterStyle} onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={handleClose} style={webFooterButtonStyle}>
          ✕ Toca aquí para cerrar (Esc)
        </button>
      </div>
    </div>
  );

  if (Platform.OS === "web") {
    return <>{renderPortal(renderWebViewer())}</>;
  }

  return renderNativeViewer();
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.96)",
    justifyContent: "space-between",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: Platform.OS === "ios" ? 52 : 24,
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 2,
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  closeButton: {
    backgroundColor: "rgba(239, 68, 68, 0.92)",
  },
  closeButtonText: {
    fontWeight: "700",
  },
  actionText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  imageArea: {
    flex: 1,
    width: "100%",
    position: "relative",
  },
  verticalScroll: {
    flex: 1,
    width: "100%",
  },
  verticalScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  horizontalScroll: {
    width: "100%",
  },
  horizontalScrollContent: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: "100%",
    paddingHorizontal: 16,
  },
  image: {
    borderRadius: 12,
  },
  statusOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  statusText: {
    color: "#E2E8F0",
    fontSize: 13.5,
    textAlign: "center",
  },
  retryButton: {
    backgroundColor: "#FF8C00",
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 4,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  footer: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 34 : 18,
  },
  footerCloseButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.24)",
  },
  footerText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
});

const webOverlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100vw",
  height: "100vh",
  backgroundColor: "rgba(0, 0, 0, 0.96)",
  backdropFilter: "blur(8px)",
  WebkitBackdropFilter: "blur(8px)",
  zIndex: 99999999,
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "16px",
  boxSizing: "border-box",
};

const webHeaderStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: "560px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "8px",
  padding: "10px 16px",
  backgroundColor: "rgba(255, 255, 255, 0.15)",
  borderRadius: "30px",
  border: "1px solid rgba(255, 255, 255, 0.25)",
  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.4)",
  boxSizing: "border-box",
};

const webHeaderTitleStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  color: "#FFFFFF",
  fontSize: "13px",
  fontWeight: 600,
  minWidth: 0,
};

const webHeaderActionsStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  flexShrink: 0,
};

const webButtonStyle: React.CSSProperties = {
  backgroundColor: "rgba(255, 255, 255, 0.2)",
  color: "#FFFFFF",
  border: "none",
  borderRadius: "20px",
  padding: "8px 16px",
  cursor: "pointer",
  fontSize: "13px",
  fontWeight: 600,
};

const webCloseButtonStyle: React.CSSProperties = {
  ...webButtonStyle,
  backgroundColor: "#EF4444",
  padding: "8px 20px",
  fontSize: "14px",
  fontWeight: 700,
  boxShadow: "0 2px 8px rgba(239, 68, 68, 0.5)",
};

const webImageAreaStyle: React.CSSProperties = {
  flex: 1,
  width: "100%",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  overflow: "auto",
  padding: "16px",
  boxSizing: "border-box",
  position: "relative",
};

const webStatusStyle: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "12px",
  pointerEvents: "none",
  zIndex: 2,
};

const webRetryButtonStyle: React.CSSProperties = {
  backgroundColor: "#FF8C00",
  color: "#FFFFFF",
  border: "none",
  borderRadius: "10px",
  padding: "9px 18px",
  cursor: "pointer",
  fontSize: "13px",
  fontWeight: 700,
  pointerEvents: "auto",
};

const webFooterStyle: React.CSSProperties = {
  padding: "8px",
};

const webFooterButtonStyle: React.CSSProperties = {
  backgroundColor: "rgba(255, 255, 255, 0.14)",
  color: "#FFFFFF",
  border: "1px solid rgba(255, 255, 255, 0.28)",
  borderRadius: "20px",
  padding: "8px 22px",
  cursor: "pointer",
  fontSize: "13px",
  fontWeight: 600,
};
