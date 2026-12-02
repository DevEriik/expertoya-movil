import { Coords, isInCoverageZone } from "@/utils/geoZone";
import { COVERAGE_CENTER, MapPinData } from "./leafletMapHtml";
import { MapProfessionalItem } from "./MapOverlayCard";

const CITY_ANCHORS: Record<string, Coords> = {
  plottier: { lat: -38.9667, lng: -68.2333 },
  cipolletti: { lat: -38.9339, lng: -67.9903 },
  neuquen: { lat: -38.9516, lng: -68.0591 },
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function resolveProfessionalCoords(
  pro: MapProfessionalItem,
  userCoords: Coords | null,
): Coords {
  if (typeof pro.latitud === "number" && typeof pro.longitud === "number") {
    return { lat: pro.latitud, lng: pro.longitud };
  }
  if (typeof pro.lat === "number" && typeof pro.lng === "number") {
    return { lat: pro.lat, lng: pro.lng };
  }

  const direccion = (pro.usuario.ubicacion?.direccion || "").toLowerCase();
  let anchor: Coords =
    userCoords && isInCoverageZone(userCoords)
      ? userCoords
      : CITY_ANCHORS.neuquen;

  if (direccion.includes("plottier")) {
    anchor = CITY_ANCHORS.plottier;
  } else if (direccion.includes("cipolletti")) {
    anchor = CITY_ANCHORS.cipolletti;
  } else if (direccion.includes("neuqu")) {
    anchor = CITY_ANCHORS.neuquen;
  }

  const hash = hashString(String(pro._id));
  const angleRad = ((hash % 360) * Math.PI) / 180;
  // ~111 km per degree latitude. Keep offset realistic within neighborhood/distance.
  const targetKm =
    typeof pro.distanciaKm === "number" && pro.distanciaKm > 0
      ? Math.min(pro.distanciaKm, 12)
      : 0.4 + ((hash >> 8) % 26) * 0.12;

  const dLat = (targetKm / 111) * Math.cos(angleRad);
  const dLng =
    (targetKm / (111 * Math.cos((anchor.lat * Math.PI) / 180))) *
    Math.sin(angleRad);

  const candidate = {
    lat: Number((anchor.lat + dLat).toFixed(6)),
    lng: Number((anchor.lng + dLng).toFixed(6)),
  };

  return isInCoverageZone(candidate) ? candidate : anchor;
}

export function buildMapPins(
  profesionales: MapProfessionalItem[],
  userCoords: Coords | null,
): MapPinData[] {
  return profesionales.map((pro) => {
    const pos = resolveProfessionalCoords(pro, userCoords);
    return {
      id: String(pro._id),
      name: `${pro.usuario.nombre} ${pro.usuario.apellido}`.trim(),
      profession: pro.profesiones.map((p) => p.nombre).join(", "),
      rating:
        typeof pro.usuario.calificacionPromedio === "number"
          ? pro.usuario.calificacionPromedio
          : null,
      lat: pos.lat,
      lng: pos.lng,
    };
  });
}

export function haversineKm(a: Coords, b: Coords): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function getInitialMapView(userCoords: Coords | null): {
  center: Coords;
  zoom: number;
} {
  if (userCoords && isInCoverageZone(userCoords)) {
    return { center: userCoords, zoom: 13 };
  }
  return { center: COVERAGE_CENTER, zoom: 11 };
}
