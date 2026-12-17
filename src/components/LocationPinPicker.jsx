import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Navigation, Search } from 'lucide-react';
import {
  forwardGeocodeAddress,
  getPreciseCurrentPosition,
  normalizeCoords,
  reverseGeocodePrecise
} from '../services/locationService';

/**
 * Interactive Leaflet Pin Picker for locking exact shop/pickup coordinates.
 * Clicking on the map, dragging the marker, using GPS, or geocoding the typed
 * address updates exact { lat, lng } coordinates along with resolved street text.
 */
export default function LocationPinPicker({
  coords,
  addressText = '',
  onLocationChange,
  label = 'Pin Exact Shop Location on Map',
  height = 220
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const accuracyCircleRef = useRef(null);
  const onChangeRef = useRef(onLocationChange);
  onChangeRef.current = onLocationChange;

  const [detecting, setDetecting] = useState(false);
  const [locatingText, setLocatingText] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const validCoords = normalizeCoords(coords);

  const commitPoint = async (lat, lng, accuracy = null, updateAddress = true) => {
    const exactLat = Number(lat.toFixed(6));
    const exactLng = Number(lng.toFixed(6));
    let resolvedAddress = addressText;
    let geo = null;

    if (updateAddress) {
      try {
        geo = await reverseGeocodePrecise(exactLat, exactLng);
        if (geo?.displayName) {
          resolvedAddress = geo.displayName;
        }
      } catch (err) {
        console.warn('Reverse geocode error:', err);
      }
    }

    onChangeRef.current?.({
      lat: exactLat,
      lng: exactLng,
      accuracy,
      address: resolvedAddress,
      geo
    });
  };

  // Initialize interactive Leaflet map once
  useEffect(() => {
    const L = window.L;
    if (!L || !mapContainerRef.current) return;

    const initial = normalizeCoords(coords) || { lat: 9.082, lng: 8.6753 };
    const zoom = normalizeCoords(coords) ? 17 : 6;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
      attributionControl: false
    }).setView([initial.lat, initial.lng], zoom);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    const icon = L.divIcon({
      html: `
        <div class="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white shadow-lg flex items-center justify-center text-white">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4-4h12l4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/></svg>
        </div>
      `,
      className: 'custom-leaflet-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18]
    });

    const marker = L.marker([initial.lat, initial.lng], {
      draggable: true,
      icon
    }).addTo(map);

    marker.on('dragend', async () => {
      const pos = marker.getLatLng();
      setStatusMsg(`Pin dropped at ${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`);
      await commitPoint(pos.lat, pos.lng, null, true);
    });

    map.on('click', async (e) => {
      const pos = e.latlng;
      marker.setLatLng(pos);
      setStatusMsg(`Pin moved to ${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`);
      await commitPoint(pos.lat, pos.lng, null, true);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Fix map sizing inside modals/tabs after mount
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      accuracyCircleRef.current = null;
    };
  }, []);

  // Keep map & marker synced with external coordinate updates
  useEffect(() => {
    const L = window.L;
    if (!L || !mapRef.current || !markerRef.current || !validCoords) return;

    const current = markerRef.current.getLatLng();
    if (
      Math.abs(current.lat - validCoords.lat) > 0.00001 ||
      Math.abs(current.lng - validCoords.lng) > 0.00001
    ) {
      markerRef.current.setLatLng([validCoords.lat, validCoords.lng]);
      mapRef.current.setView([validCoords.lat, validCoords.lng], 17);
    }

    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }
    if (validCoords.accuracy && validCoords.accuracy > 0) {
      accuracyCircleRef.current = L.circle([validCoords.lat, validCoords.lng], {
        radius: validCoords.accuracy,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 0.12,
        weight: 1
      }).addTo(mapRef.current);
    }
  }, [validCoords?.lat, validCoords?.lng, validCoords?.accuracy]);

  const handleUseGps = async () => {
    setDetecting(true);
    setStatusMsg('Acquiring high-precision GPS fix...');
    try {
      const pos = await getPreciseCurrentPosition({ targetAccuracyMeters: 20, maxWaitMs: 7000 });
      setStatusMsg(`GPS locked (±${pos.accuracy}m) at ${pos.latitude.toFixed(6)}, ${pos.longitude.toFixed(6)}`);
      await commitPoint(pos.latitude, pos.longitude, pos.accuracy, true);
    } catch (err) {
      setStatusMsg(err.message || 'Unable to acquire GPS fix.');
    } finally {
      setDetecting(false);
    }
  };

  const handleLocateTyped = async () => {
    if (!addressText || !addressText.trim()) {
      setStatusMsg('Enter a shop address above first, then click Find on Map.');
      return;
    }
    setLocatingText(true);
    setStatusMsg('Searching exact coordinates for address...');
    try {
      const matches = await forwardGeocodeAddress(addressText);
      if (matches.length > 0) {
        const best = matches[0];
        setStatusMsg(`Located: ${best.lat.toFixed(6)}, ${best.lng.toFixed(6)} — drag pin to fine-tune`);
        await commitPoint(best.lat, best.lng, null, false);
      } else {
        setStatusMsg('Address not found automatically. Click directly on the map or use GPS.');
      }
    } finally {
      setLocatingText(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700 uppercase font-headings flex items-center gap-1.5">
          <MapPin size={12} className="text-emerald-600" /> {label}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={detecting}
            onClick={handleUseGps}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Crosshair size={12} className={detecting ? 'animate-spin' : ''} />
            {detecting ? 'Locking GPS...' : 'Use Exact GPS'}
          </button>
          <button
            type="button"
            disabled={locatingText}
            onClick={handleLocateTyped}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Search size={12} />
            {locatingText ? 'Searching...' : 'Find on Map'}
          </button>
        </div>
      </div>

      <div
        ref={mapContainerRef}
        className="w-full rounded-2xl border border-slate-200 shadow-inner overflow-hidden relative bg-slate-100 min-h-[200px] sm:min-h-[240px]"
        style={{ height: height ? `${height}px` : undefined, maxHeight: '60dvh', zIndex: 1 }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <span className="text-slate-500 flex items-center gap-1">
          <Navigation size={11} className="text-emerald-600 shrink-0" />
          Drag the green shop pin or click the building roof on the map for exact pickup coordinates.
        </span>
        {validCoords && (
          <span className="font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
            {validCoords.lat.toFixed(6)}, {validCoords.lng.toFixed(6)}
          </span>
        )}
      </div>

      {statusMsg && (
        <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50/70 border border-emerald-100 rounded-lg px-2.5 py-1.5">
          {statusMsg}
        </p>
      )}
    </div>
  );
}
