export interface MapPinData {
  id: string;
  name: string;
  profession: string;
  rating: number | null;
  lat: number;
  lng: number;
}

export interface MapCenter {
  lat: number;
  lng: number;
}

export const COVERAGE_CENTER: MapCenter = {
  lat: -38.9516,
  lng: -68.095,
};

export function buildLeafletMapHtml(options: {
  isDark: boolean;
  initialCenter: MapCenter;
  initialZoom: number;
}): string {
  const { isDark, initialCenter, initialZoom } = options;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #map {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${isDark ? "#121826" : "#F3F4F6"};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      opacity: 0.75;
    }
    ${isDark ? `.leaflet-tile-pane { filter: brightness(0.88) contrast(1.06) saturate(0.9); }` : ""}

    /* User location radar pulse */
    .user-radar-wrap {
      position: relative;
      width: 44px;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-radar-ring {
      position: absolute;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(26, 115, 232, 0.28);
      border: 2px solid rgba(26, 115, 232, 0.65);
      animation: radarPulse 2.2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .user-radar-ring-2 {
      position: absolute;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(26, 115, 232, 0.18);
      animation: radarPulse 2.2s cubic-bezier(0.22, 1, 0.36, 1) 1.1s infinite;
    }
    .user-radar-dot {
      position: relative;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #1A73E8;
      border: 3px solid #FFFFFF;
      box-shadow: 0 2px 8px rgba(26, 115, 232, 0.55);
      z-index: 2;
    }
    @keyframes radarPulse {
      0% { transform: scale(0.35); opacity: 0.95; }
      100% { transform: scale(1.65); opacity: 0; }
    }

    /* Animated professional pins */
    .pro-pin-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      transition: transform 0.2s ease;
    }
    .pro-pin-halo {
      position: absolute;
      top: 2px;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: rgba(255, 140, 0, 0.32);
      animation: pinPulse 2.4s ease-out infinite;
    }
    .pro-pin-badge {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 5px 9px;
      border-radius: 18px;
      background: #FF8C00;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 800;
      border: 2px solid #FFFFFF;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
      white-space: nowrap;
      z-index: 2;
      animation: pinDrop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .pro-pin-wrap.selected .pro-pin-badge {
      background: #1A237E;
      transform: scale(1.12);
      border-color: #FFB74D;
      box-shadow: 0 6px 16px rgba(26, 35, 126, 0.45);
    }
    .pro-pin-tip {
      width: 0;
      height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 7px solid #FF8C00;
      margin-top: -1px;
      z-index: 2;
    }
    .pro-pin-wrap.selected .pro-pin-tip {
      border-top-color: #1A237E;
    }
    @keyframes pinPulse {
      0% { transform: scale(0.8); opacity: 0.75; }
      70% { transform: scale(1.55); opacity: 0; }
      100% { transform: scale(1.55); opacity: 0; }
    }
    @keyframes pinDrop {
      0% { transform: translateY(-10px) scale(0.75); opacity: 0; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    (function() {
      var map = L.map('map', {
        zoomControl: false,
        attributionControl: true
      }).setView([${initialCenter.lat}, ${initialCenter.lng}], ${initialZoom});

      L.control.zoom({ position: 'topright' }).addTo(map);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
      }).addTo(map);

      var userMarker = null;
      var radiusCircle = null;
      var proLayer = L.layerGroup().addTo(map);
      var currentPins = [];
      var selectedProId = null;

      function emitToApp(payload) {
        var msg = JSON.stringify(payload);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(msg);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(msg, '*');
        }
      }

      map.on('click', function() {
        if (selectedProId !== null) {
          selectedProId = null;
          renderPins(currentPins, null);
          emitToApp({ type: 'CLEAR_SELECTION' });
        }
      });

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function renderUser(userCoords, radioKm) {
        if (userMarker) {
          map.removeLayer(userMarker);
          userMarker = null;
        }
        if (radiusCircle) {
          map.removeLayer(radiusCircle);
          radiusCircle = null;
        }
        if (!userCoords || typeof userCoords.lat !== 'number' || typeof userCoords.lng !== 'number') {
          return;
        }

        if (radioKm && radioKm > 0) {
          radiusCircle = L.circle([userCoords.lat, userCoords.lng], {
            radius: radioKm * 1000,
            color: '#1A73E8',
            weight: 1.5,
            opacity: 0.45,
            fillColor: '#1A73E8',
            fillOpacity: 0.08
          }).addTo(map);
        }

        var userIcon = L.divIcon({
          className: '',
          html: '<div class="user-radar-wrap"><div class="user-radar-ring"></div><div class="user-radar-ring-2"></div><div class="user-radar-dot"></div></div>',
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        });

        userMarker = L.marker([userCoords.lat, userCoords.lng], {
          icon: userIcon,
          zIndexOffset: 1000
        }).addTo(map);
      }

      function renderPins(pins, activeId) {
        proLayer.clearLayers();
        if (!Array.isArray(pins)) return;

        pins.forEach(function(pin) {
          var isSelected = activeId && String(activeId) === String(pin.id);
          var ratingLabel = (typeof pin.rating === 'number' && pin.rating > 0)
            ? ('★ ' + pin.rating.toFixed(1))
            : '★ Nuevo';
          var shortName = escapeHtml((pin.name || '').split(' ')[0] || 'Pro');

          var icon = L.divIcon({
            className: '',
            html: '<div class="pro-pin-wrap ' + (isSelected ? 'selected' : '') + '">' +
                    '<div class="pro-pin-halo"></div>' +
                    '<div class="pro-pin-badge">' + shortName + ' · ' + ratingLabel + '</div>' +
                    '<div class="pro-pin-tip"></div>' +
                  '</div>',
            iconSize: [110, 36],
            iconAnchor: [55, 36]
          });

          var marker = L.marker([pin.lat, pin.lng], {
            icon: icon,
            zIndexOffset: isSelected ? 900 : 500
          });

          marker.on('click', function(e) {
            L.DomEvent.stopPropagation(e);
            selectedProId = pin.id;
            renderPins(currentPins, selectedProId);
            map.panTo([pin.lat, pin.lng], { animate: true });
            emitToApp({ type: 'SELECT_PRO', id: pin.id });
          });

          marker.addTo(proLayer);
        });
      }

      window.__EXPERTOYA_UPDATE_MAP = function(data) {
        if (!data) return;
        currentPins = Array.isArray(data.pins) ? data.pins : [];
        selectedProId = data.selectedId || null;
        renderUser(data.userCoords || null, data.radioKm || 0);
        renderPins(currentPins, selectedProId);

        if (data.recenter && data.center) {
          map.setView([data.center.lat, data.center.lng], data.zoom || 13, { animate: true });
        }
      };

      window.__EXPERTOYA_CENTER = function(lat, lng, zoom) {
        map.setView([lat, lng], zoom || 13, { animate: true });
      };

      window.addEventListener('message', function(event) {
        try {
          var payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          if (payload && payload.type === 'UPDATE_MAP') {
            window.__EXPERTOYA_UPDATE_MAP(payload.data);
          } else if (payload && payload.type === 'CENTER_MAP') {
            window.__EXPERTOYA_CENTER(payload.lat, payload.lng, payload.zoom);
          }
        } catch (err) {}
      });

      emitToApp({ type: 'MAP_READY' });
    })();
  </script>
</body>
</html>`;
}
