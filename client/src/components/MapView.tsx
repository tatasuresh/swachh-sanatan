import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMap, CircleMarker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pinIcon = L.divIcon({
  className: 'map-pin',
  html: '<svg width="36" height="36" viewBox="0 0 24 24" fill="#C2410C" stroke="#FFFFFF" stroke-width="1.5"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z"/><circle cx="12" cy="9" r="2.5" fill="#FFFFFF"/></svg>',
  iconSize: [36, 36],
  iconAnchor: [18, 34],
});

function Recenter({ lat, lng, zoom }: { lat: number; lng: number; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], zoom ?? map.getZoom(), { animate: true });
  }, [lat, lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function PinMap({ lat, lng, draggable, onMove, height = 150 }: { lat: number; lng: number; draggable?: boolean; onMove?: (lat: number, lng: number) => void; height?: number }) {
  return (
    <MapContainer center={[lat, lng]} zoom={17} style={{ height, width: '100%' }} zoomControl={false} attributionControl={true} scrollWheelZoom={false}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
      <Marker
        position={[lat, lng]}
        icon={pinIcon}
        draggable={draggable}
        eventHandlers={{
          dragend: (e) => {
            const p = (e.target as L.Marker).getLatLng();
            onMove?.(p.lat, p.lng);
          },
        }}
      />
      <Recenter lat={lat} lng={lng} />
    </MapContainer>
  );
}

export type Spot = { key: number; lat: number; lng: number; n: number; level: string; name: string };

export function HotspotMap({ spots, selected, onSelect, height = 520 }: { spots: Spot[]; selected?: number | null; onSelect: (k: number) => void; height?: number | string }) {
  const center = spots[0] ? [spots[0].lat, spots[0].lng] : [13.0869, 80.2101];
  const color = (lv: string) => (lv === 'Critical' ? '#9A3412' : lv === 'High' ? '#EA580C' : '#FDBA74');
  return (
    <MapContainer center={center as [number, number]} zoom={15} style={{ height, width: '100%', borderRadius: 18 }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
      {spots.map((s) => (
        <CircleMarker
          key={s.key}
          center={[s.lat, s.lng]}
          radius={s.level === 'Critical' ? 24 : s.level === 'High' ? 18 : 12}
          pathOptions={{ color: s.key === selected ? '#1C1917' : '#FFFFFF', weight: s.key === selected ? 4 : 3, fillColor: color(s.level), fillOpacity: 0.9 }}
          eventHandlers={{ click: () => onSelect(s.key) }}
        >
          <Tooltip direction="center" permanent className="spot-label">
            {s.n}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
