import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { Coords, isInCoverageZone } from "@/utils/geoZone";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import WebView, { WebViewMessageEvent } from "react-native-webview";

const NativeWebView = WebView as unknown as React.ComponentType<any>;
import { buildLeafletMapHtml, COVERAGE_CENTER } from "./leafletMapHtml";
import { MapOverlayCard, MapProfessionalItem } from "./MapOverlayCard";
import { buildMapPins, getInitialMapView } from "./mapUtils";

interface ProfessionalsMapProps {
  profesionales: MapProfessionalItem[];
  userCoords: Coords | null;
  radioKm?: number;
  onSelectProfesional: (pro: MapProfessionalItem) => void;
}

export const ProfessionalsMap: React.FC<ProfessionalsMapProps> = ({
  profesionales,
  userCoords,
  radioKm = 10,
  onSelectProfesional,
}) => {
  const colors = useTheme();
  const { isDarkMode } = useAccessibility();
  const webViewRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const initialViewRef = useRef(getInitialMapView(userCoords));

  const html = useMemo(
    () =>
      buildLeafletMapHtml({
        isDark: isDarkMode,
        initialCenter: initialViewRef.current.center,
        initialZoom: initialViewRef.current.zoom,
      }),
    [isDarkMode],
  );

  const pins = useMemo(
    () => buildMapPins(profesionales, userCoords),
    [profesionales, userCoords],
  );

  const selectedPro = useMemo(
    () =>
      selectedId
        ? profesionales.find((p) => String(p._id) === String(selectedId)) ?? null
        : null,
    [profesionales, selectedId],
  );

  const syncMapState = useCallback(
    (recenter = false) => {
      if (!mapReady || !webViewRef.current) return;
      const view = getInitialMapView(userCoords);
      const payload = JSON.stringify({
        pins,
        userCoords,
        radioKm,
        selectedId,
        recenter,
        center: view.center,
        zoom: view.zoom,
      });
      webViewRef.current.injectJavaScript(
        `window.__EXPERTOYA_UPDATE_MAP && window.__EXPERTOYA_UPDATE_MAP(${payload}); true;`,
      );
    },
    [mapReady, pins, userCoords, radioKm, selectedId],
  );

  useEffect(() => {
    syncMapState(false);
  }, [syncMapState]);

  const prevHadCoords = useRef(Boolean(userCoords));
  useEffect(() => {
    if (userCoords && !prevHadCoords.current && isInCoverageZone(userCoords)) {
      prevHadCoords.current = true;
      syncMapState(true);
    } else if (!userCoords) {
      prevHadCoords.current = false;
    }
  }, [userCoords, syncMapState]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg?.type === "MAP_READY") {
        setMapReady(true);
      } else if (msg?.type === "SELECT_PRO" && msg.id) {
        setSelectedId(String(msg.id));
      } else if (msg?.type === "CLEAR_SELECTION") {
        setSelectedId(null);
      }
    } catch {
      // Ignore malformed messages from WebView
    }
  };

  const handleCenterUser = () => {
    if (!userCoords || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(
      `window.__EXPERTOYA_CENTER && window.__EXPERTOYA_CENTER(${userCoords.lat}, ${userCoords.lng}, 14); true;`,
    );
  };

  const handleCenterZone = () => {
    if (!webViewRef.current) return;
    webViewRef.current.injectJavaScript(
      `window.__EXPERTOYA_CENTER && window.__EXPERTOYA_CENTER(${COVERAGE_CENTER.lat}, ${COVERAGE_CENTER.lng}, 11); true;`,
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.backgroundElement,
          borderColor: colors.backgroundSelected,
        },
      ]}
    >
      <NativeWebView
        ref={webViewRef}
        source={{ html }}
        style={styles.webview}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        onMessage={handleMessage}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      />

      <MapOverlayCard
        selectedPro={selectedPro}
        totalPins={pins.length}
        hasUserLocation={Boolean(userCoords)}
        onCenterUser={handleCenterUser}
        onCenterZone={handleCenterZone}
        onCloseCard={() => setSelectedId(null)}
        onOpenProfile={onSelectProfesional}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 310,
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    position: "relative",
  },
  webview: {
    flex: 1,
    backgroundColor: "transparent",
  },
});
