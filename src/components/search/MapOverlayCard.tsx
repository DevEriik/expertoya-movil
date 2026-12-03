import { Ionicons } from "@/components/ui/VectorIcons";
import { useTheme } from "@/hooks/use-theme";
import React from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export interface MapProfessionalItem {
  _id: string;
  usuario: {
    _id: string;
    nombre: string;
    apellido: string;
    fotoPerfil?: string;
    calificacionPromedio?: number;
    ubicacion?: { direccion?: string };
  };
  profesiones: { _id: string; nombre: string }[];
  tarifaBase?: number;
  distanciaKm?: number;
  lat?: number;
  lng?: number;
  latitud?: number;
  longitud?: number;
}

interface MapOverlayProps {
  selectedPro: MapProfessionalItem | null;
  totalPins: number;
  hasUserLocation: boolean;
  onCenterUser: () => void;
  onCenterZone: () => void;
  onCloseCard: () => void;
  onOpenProfile: (pro: MapProfessionalItem) => void;
}

export const MapOverlayCard: React.FC<MapOverlayProps> = ({
  selectedPro,
  totalPins,
  hasUserLocation,
  onCenterUser,
  onCenterZone,
  onCloseCard,
  onOpenProfile,
}) => {
  const colors = useTheme();

  const rating = selectedPro?.usuario.calificacionPromedio;
  const ratingText =
    typeof rating === "number" && rating > 0 ? rating.toFixed(1) : "Nuevo";
  const oficiosText =
    selectedPro?.profesiones.map((p) => p.nombre).join(", ") || "Profesional";

  const avatarUri =
    selectedPro?.usuario.fotoPerfil &&
    !(
      Platform.OS === "web" &&
      selectedPro.usuario.fotoPerfil.startsWith("file://")
    )
      ? selectedPro.usuario.fotoPerfil
      : selectedPro
        ? `https://ui-avatars.com/api/?name=${encodeURIComponent(
            `${selectedPro.usuario.nombre} ${selectedPro.usuario.apellido}`,
          )}`
        : "";

  return (
    <>
      {/* Top left coverage pill */}
      <View
        pointerEvents="box-none"
        style={styles.topBar}
      >
        <View
          style={[
            styles.coveragePill,
            {
              backgroundColor: colors.backgroundElement,
              borderColor: colors.backgroundSelected,
            },
          ]}
        >
          <View style={styles.liveDot} />
          <Text
            style={[styles.coverageText, { color: colors.text }]}
            numberOfLines={1}
          >
            {totalPins === 1
              ? "1 profesional en mapa"
              : `${totalPins} profesionales en zona`}
          </Text>
        </View>

        <View style={styles.mapActionsRow}>
          {hasUserLocation && (
            <TouchableOpacity
              onPress={onCenterUser}
              activeOpacity={0.85}
              style={[
                styles.mapActionBtn,
                {
                  backgroundColor: colors.backgroundElement,
                  borderColor: colors.backgroundSelected,
                },
              ]}
              accessibilityLabel="Centrar en mi ubicación"
            >
              <Ionicons name="locate" size={16} color="#1A73E8" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={onCenterZone}
            activeOpacity={0.85}
            style={[
              styles.mapActionBtn,
              {
                backgroundColor: colors.backgroundElement,
                borderColor: colors.backgroundSelected,
              },
            ]}
            accessibilityLabel="Ver zona de cobertura"
          >
            <Ionicons name="map-outline" size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom floating mini card when a pin is tapped */}
      {selectedPro && (
        <View style={styles.miniCardWrapper} pointerEvents="box-none">
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={() => onOpenProfile(selectedPro)}
            style={[
              styles.miniCard,
              {
                backgroundColor: colors.backgroundElement,
                borderColor: colors.primary,
              },
            ]}
          >
            <Image source={{ uri: avatarUri }} style={styles.avatar} />

            <View style={styles.infoCol}>
              <Text
                style={[styles.proName, { color: colors.text }]}
                numberOfLines={1}
              >
                {selectedPro.usuario.nombre} {selectedPro.usuario.apellido}
              </Text>
              <Text
                style={[styles.proTrade, { color: colors.primary }]}
                numberOfLines={1}
              >
                {oficiosText}
              </Text>
              <View style={styles.metaRow}>
                <Ionicons name="star" size={13} color="#FBBF24" />
                <Text
                  style={[styles.metaText, { color: colors.textSecondary }]}
                >
                  {ratingText}
                </Text>
                {selectedPro.distanciaKm !== undefined && (
                  <Text
                    style={[styles.metaText, { color: colors.textSecondary }]}
                  >
                    • {selectedPro.distanciaKm.toFixed(1)} km
                  </Text>
                )}
              </View>
            </View>

            <TouchableOpacity
              style={[styles.profileBtn, { backgroundColor: colors.primary }]}
              onPress={() => onOpenProfile(selectedPro)}
              activeOpacity={0.85}
            >
              <Text style={styles.profileBtnText}>Ver perfil</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onCloseCard}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Cerrar tarjeta"
            >
              <Ionicons name="close" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </TouchableOpacity>
        </View>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  topBar: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  coveragePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
    maxWidth: "74%",
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#10B981",
  },
  coverageText: {
    fontSize: 12,
    fontWeight: "700",
  },
  mapActionsRow: {
    flexDirection: "row",
    gap: 6,
  },
  mapActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  miniCardWrapper: {
    position: "absolute",
    bottom: 10,
    left: 10,
    right: 10,
  },
  miniCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 6,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  proName: {
    fontSize: 14,
    fontWeight: "700",
  },
  proTrade: {
    fontSize: 12,
    fontWeight: "600",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  metaText: {
    fontSize: 12,
    fontWeight: "600",
  },
  profileBtn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  profileBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  closeBtn: {
    padding: 2,
    alignSelf: "flex-start",
  },
});
