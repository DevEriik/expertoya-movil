import { useAccessibility } from "@/context/AccessibilityContext";
import { useTheme } from "@/hooks/use-theme";
import { Coords, isInCoverageZone } from "@/utils/geoZone";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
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
  const iframeRef = useRef<HTMLIFrameElement>(null);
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
      if (!mapReady || !iframeRef.current?.contentWindow) return;
      const view = getInitialMapView(userCoords);
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          type: "UPDATE_MAP",
          data: {
            pins,
            userCoords,
            radioKm,
            selectedId,
            recenter,
            center: view.center,
            zoom: view.zoom,
          },
        }),
        "*",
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

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      try {
        const msg =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (msg?.type === "MAP_READY") {
          setMapReady(true);
        } else if (msg?.type === "SELECT_PRO" && msg.id) {
          setSelectedId(String(msg.id));
        } else if (msg?.type === "CLEAR_SELECTION") {
          setSelectedId(null);
        }
      } catch {
        // Ignore unrelated window messages
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const handleCenterUser = () => {
    if (!userCoords || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      JSON.stringify({
        type: "CENTER_MAP",
        lat: userCoords.lat,
        lng: userCoords.lng,
        zoom: 14,
      }),
      "*",
    );
  };

  const handleCenterZone = () => {
    if (!iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      JSON.stringify({
        type: "CENTER_MAP",
        lat: COVERAGE_CENTER.lat,
        lng: COVERAGE_CENTER.lng,
        zoom: 11,
      }),
      "*",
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
      <iframe
        ref={iframeRef}
        srcDoc={html}
        title="Mapa de profesionales cercanos"
        style={{
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
        }}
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
});
