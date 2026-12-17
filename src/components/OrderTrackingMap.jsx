import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Crosshair,
  ExternalLink,
  Loader,
  Navigation,
  Ruler,
  Store
} from 'lucide-react';
import {
  calculateDistanceKm,
  fetchRoadRoute,
  forwardGeocodeAddress,
  normalizeCoords
} from '../services/locationService';

function formatDurationLabel(minutes, distKm) {
  if (!Number.isFinite(minutes) && Number.isFinite(distKm)) {
    minutes = Math.max(2, Math.round(((distKm * 1.3) / 28) * 60));
  }
  if (!Number.isFinite(minutes)) return { label: '—', color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' };
  if (minutes < 25) return { label: `${minutes} mins`, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' };
  if (minutes < 60) return { label: `${minutes} mins`, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' };
  const hrs = Math.floor(minutes / 60);
  const rem = Math.round(minutes % 60);
  return {
    label: rem > 0 ? `${hrs}h ${rem}m` : `${hrs} hr`,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200'
  };
}

async function resolveLocationCoords(explicitCoords, textAddress) {
  const direct = normalizeCoords(explicitCoords);
  if (direct) return direct;

  const textCoords = normalizeCoords(textAddress);
  if (textCoords) return textCoords;

  if (!textAddress || typeof textAddress !== 'string' || !textAddress.trim()) {
    return null;
  }

  try {
    const matches = await forwardGeocodeAddress(textAddress);
    if (matches && matches.length > 0) {
      return { lat: matches[0].lat, lng: matches[0].lng };
    }
  } catch (err) {
    console.warn('Geocoding failed for:', textAddress, err);
  }
  return null;
}

export default function OrderTrackingMap({
  vendorLocation,
  vendorCoords: explicitVendorCoords,
  vendorName,
  deliveryAddress,
  deliveryCoords: explicitDeliveryCoords,
  deliveryBoyLocation,
  deliveryBoyName,
  deliveryStatus = ''
}) {
  const [resolvedVendor, setResolvedVendor] = useState(() => normalizeCoords(explicitVendorCoords));
  const [resolvedDelivery, setResolvedDelivery] = useState(() => normalizeCoords(explicitDeliveryCoords));
  const [calcState, setCalcState] = useState('idle');
  const [routeMetrics, setRouteMetrics] = useState(null);
  const [routeGeometry, setRouteGeometry] = useState({ pickupLeg: null, deliveryLeg: null });

  const normalizedRider = useMemo(() => normalizeCoords(deliveryBoyLocation), [deliveryBoyLocation]);
  const isPickedUp =
    deliveryStatus === 'picked_up' ||
    deliveryStatus === 'out_for_delivery' ||
    deliveryStatus === 'delivered';

  // Map DOM & Leaflet Layer Refs
  const mapContainerRef = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef({ vendor: null, delivery: null, deliveryBoy: null, riderAccuracy: null });
  const routesRef = useRef({ pickupLeg: null, deliveryLeg: null });
  const hasFittedStageRef = useRef('');

  // ── 1. Resolve exact Vendor Pickup & Customer Drop-off coordinates ──────────
  useEffect(() => {
    let cancelled = false;
    const resolveBoth = async () => {
      const immediateVendor = normalizeCoords(explicitVendorCoords);
      const immediateDelivery = normalizeCoords(explicitDeliveryCoords);

      if (immediateVendor) setResolvedVendor(immediateVendor);
      if (immediateDelivery) setResolvedDelivery(immediateDelivery);

      if (immediateVendor && immediateDelivery) {
        return;
      }

      if (!vendorLocation && !deliveryAddress) return;
      setCalcState('loading');

      const vCoords = immediateVendor || (await resolveLocationCoords(null, vendorLocation));
      if (!immediateDelivery && !immediateVendor) {
        await new Promise((r) => setTimeout(r, 350));
      }
      const dCoords = immediateDelivery || (await resolveLocationCoords(null, deliveryAddress));

      if (cancelled) return;
      if (vCoords) setResolvedVendor(vCoords);
      if (dCoords) setResolvedDelivery(dCoords);

      if (!vCoords || !dCoords) {
        setCalcState('error');
      }
    };

    resolveBoth();
    return () => {
      cancelled = true;
    };
  }, [explicitVendorCoords, explicitDeliveryCoords, vendorLocation, deliveryAddress]);

  // ── 2. Fetch Real Street Route(s) & Exact Distance / ETA ──────────────────
  useEffect(() => {
    let cancelled = false;

    const computeRoutes = async () => {
      if (!resolvedVendor && !resolvedDelivery) return;

      if (normalizedRider && resolvedVendor && !isPickedUp) {
        // Pre-pickup stage: Leg 1 (Rider -> Shop Pickup) + Leg 2 (Shop -> Customer)
        const [leg1, leg2] = await Promise.all([
          fetchRoadRoute([normalizedRider, resolvedVendor]),
          resolvedDelivery ? fetchRoadRoute([resolvedVendor, resolvedDelivery]) : Promise.resolve(null)
        ]);
        if (cancelled) return;

        setRouteGeometry({
          pickupLeg: leg1?.coordinates || null,
          deliveryLeg: leg2?.coordinates || null
        });

        const leg1Km = leg1?.distanceKm ?? calculateDistanceKm(normalizedRider.lat, normalizedRider.lng, resolvedVendor.lat, resolvedVendor.lng);
        const leg2Km = leg2?.distanceKm ?? (resolvedDelivery ? calculateDistanceKm(resolvedVendor.lat, resolvedVendor.lng, resolvedDelivery.lat, resolvedDelivery.lng) : 0);
        const totalKm = Number((leg1Km + leg2Km).toFixed(2));
        const totalMins = (leg1?.durationMinutes || 0) + (leg2?.durationMinutes || 0);

        setRouteMetrics({
          primaryLabel: 'To Shop Pickup',
          km: leg1Km.toFixed(1),
          eta: formatDurationLabel(leg1?.durationMinutes, leg1Km),
          secondaryLabel: resolvedDelivery ? `Total to drop-off: ${totalKm.toFixed(1)} km (${totalMins} mins)` : null,
          isRoadRoute: Boolean(leg1?.isRoadRoute)
        });
        setCalcState('done');
        return;
      }

      if (normalizedRider && resolvedDelivery && isPickedUp) {
        // Post-pickup stage: Live Rider -> Customer Exact Doorstep
        const activeRoute = await fetchRoadRoute([normalizedRider, resolvedDelivery]);
        if (cancelled) return;

        setRouteGeometry({
          pickupLeg: null,
          deliveryLeg: activeRoute?.coordinates || null
        });

        const remKm = activeRoute?.distanceKm ?? calculateDistanceKm(normalizedRider.lat, normalizedRider.lng, resolvedDelivery.lat, resolvedDelivery.lng);
        setRouteMetrics({
          primaryLabel: 'Remaining to Drop-off',
          km: remKm.toFixed(1),
          eta: formatDurationLabel(activeRoute?.durationMinutes, remKm),
          secondaryLabel: activeRoute?.isRoadRoute ? 'Live street route from rider GPS' : 'Live direct estimate',
          isRoadRoute: Boolean(activeRoute?.isRoadRoute)
        });
        setCalcState('done');
        return;
      }

      if (resolvedVendor && resolvedDelivery) {
        // Base route: Vendor Shop -> Customer Doorstep
        const baseRoute = await fetchRoadRoute([resolvedVendor, resolvedDelivery]);
        if (cancelled) return;

        setRouteGeometry({
          pickupLeg: null,
          deliveryLeg: baseRoute?.coordinates || null
        });

        const distKm = baseRoute?.distanceKm ?? calculateDistanceKm(resolvedVendor.lat, resolvedVendor.lng, resolvedDelivery.lat, resolvedDelivery.lng);
        setRouteMetrics({
          primaryLabel: 'Shop to Doorstep',
          km: distKm.toFixed(1),
          eta: formatDurationLabel(baseRoute?.durationMinutes, distKm),
          secondaryLabel: baseRoute?.isRoadRoute ? 'Verified street distance via OSRM' : 'Estimated road distance',
          isRoadRoute: Boolean(baseRoute?.isRoadRoute)
        });
        setCalcState('done');
      }
    };

    computeRoutes();
    return () => {
      cancelled = true;
    };
  }, [resolvedVendor, resolvedDelivery, normalizedRider?.lat, normalizedRider?.lng, isPickedUp]);

  // ── 3. Initialize Leaflet Map once ────────────────────────────────────────
  useEffect(() => {
    if (!window.L || !mapContainerRef.current) return;

    if (!mapInstance.current) {
      mapInstance.current = window.L.map(mapContainerRef.current, {
        zoomControl: true,
        scrollWheelZoom: true,
        attributionControl: false
      }).setView([9.082, 8.6753], 6);

      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      }).addTo(mapInstance.current);

      setTimeout(() => {
        mapInstance.current?.invalidateSize();
      }, 150);
    }

    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        markersRef.current = { vendor: null, delivery: null, deliveryBoy: null, riderAccuracy: null };
        routesRef.current = { pickupLeg: null, deliveryLeg: null };
        hasFittedStageRef.current = '';
      }
    };
  }, []);

  const recenterMap = (force = true) => {
    const map = mapInstance.current;
    if (!map) return;
    const points = [];
    if (resolvedVendor) points.push([resolvedVendor.lat, resolvedVendor.lng]);
    if (resolvedDelivery) points.push([resolvedDelivery.lat, resolvedDelivery.lng]);
    if (normalizedRider) points.push([normalizedRider.lat, normalizedRider.lng]);

    if (points.length === 1) {
      map.setView(points[0], 16);
    } else if (points.length > 1 && force) {
      map.fitBounds(points, { padding: [55, 55], maxZoom: 16 });
    }
  };

  // ── 4. Update Markers, GPS Accuracy Ring & Road Polylines ─────────────────
  useEffect(() => {
    const L = window.L;
    const map = mapInstance.current;
    if (!L || !map) return;

    const activePositions = [];

    // 4a. Vendor Shop Pickup Marker
    if (resolvedVendor) {
      const pos = [resolvedVendor.lat, resolvedVendor.lng];
      const popupHtml = `
        <strong>${vendorName || 'Vendor Shop Pickup'}</strong><br/>
        <span class="text-xs text-gray-500">${vendorLocation || ''}</span><br/>
        <span class="text-[10px] font-mono text-emerald-700">${resolvedVendor.lat.toFixed(6)}, ${resolvedVendor.lng.toFixed(6)}</span>
      `;
      if (markersRef.current.vendor) {
        markersRef.current.vendor.setLatLng(pos).setPopupContent(popupHtml);
      } else {
        const icon = L.divIcon({
          html: `
            <div class="pulse-ring-container">
              <div class="w-10 h-10 rounded-full bg-emerald-600 border-2 border-white shadow-lg flex items-center justify-center text-white">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4-4h12l4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/></svg>
              </div>
            </div>
          `,
          className: 'custom-leaflet-marker',
          iconSize: [40, 40],
          iconAnchor: [20, 20]
        });
        markersRef.current.vendor = L.marker(pos, { icon }).addTo(map).bindPopup(popupHtml);
      }
      activePositions.push(pos);
    }

    // 4b. Customer Delivery Marker
    if (resolvedDelivery) {
      const pos = [resolvedDelivery.lat, resolvedDelivery.lng];
      const popupHtml = `
        <strong>Delivery Destination</strong><br/>
        <span class="text-xs text-gray-500">${deliveryAddress || ''}</span><br/>
        <span class="text-[10px] font-mono text-blue-700">${resolvedDelivery.lat.toFixed(6)}, ${resolvedDelivery.lng.toFixed(6)}</span>
      `;
      if (markersRef.current.delivery) {
        markersRef.current.delivery.setLatLng(pos).setPopupContent(popupHtml);
      } else {
        const icon = L.divIcon({
          html: `
            <div class="pulse-ring-container">
              <div class="w-10 h-10 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center text-white">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
              </div>
            </div>
          `,
          className: 'custom-leaflet-marker',
          iconSize: [40, 40],
          iconAnchor: [20, 20]
        });
        markersRef.current.delivery = L.marker(pos, { icon }).addTo(map).bindPopup(popupHtml);
      }
      activePositions.push(pos);
    }

    // 4c. Live Delivery Boy Marker & Accuracy Ring
    if (normalizedRider) {
      const pos = [normalizedRider.lat, normalizedRider.lng];
      const updatedLabel = normalizedRider.updatedAt
        ? new Date(normalizedRider.updatedAt).toLocaleTimeString()
        : 'Live now';
      const accLabel = normalizedRider.accuracy ? ` · ±${normalizedRider.accuracy}m` : '';
      const popupHtml = `
        <strong>${deliveryBoyName || 'Delivery Rider'} (${isPickedUp ? 'Delivering' : 'Heading to Shop'})</strong><br/>
        <span class="text-xs text-gray-500">Updated ${updatedLabel}${accLabel}</span><br/>
        <span class="text-[10px] font-mono text-orange-600">${normalizedRider.lat.toFixed(6)}, ${normalizedRider.lng.toFixed(6)}</span>
      `;

      if (markersRef.current.deliveryBoy) {
        markersRef.current.deliveryBoy.setLatLng(pos).setPopupContent(popupHtml);
      } else {
        const icon = L.divIcon({
          html: `
            <div class="pulse-ring-container">
              <div class="pulse-ring"></div>
              <div class="w-11 h-11 rounded-full bg-orange-500 border-2 border-white shadow-xl flex items-center justify-center text-white z-20">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="2.5"/><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14H7.5L4 10h5.5l1.5 2.5 3.5-3.5 1.5 1.5-1.5 2.5H19"/></svg>
              </div>
            </div>
          `,
          className: 'custom-leaflet-marker',
          iconSize: [48, 48],
          iconAnchor: [24, 24]
        });
        markersRef.current.deliveryBoy = L.marker(pos, { icon, zIndexOffset: 500 })
          .addTo(map)
          .bindPopup(popupHtml);
      }

      if (markersRef.current.riderAccuracy) {
        markersRef.current.riderAccuracy.remove();
        markersRef.current.riderAccuracy = null;
      }
      if (normalizedRider.accuracy && normalizedRider.accuracy > 0) {
        markersRef.current.riderAccuracy = L.circle(pos, {
          radius: normalizedRider.accuracy,
          color: '#f97316',
          fillColor: '#fb923c',
          fillOpacity: 0.12,
          weight: 1
        }).addTo(map);
      }
      activePositions.push(pos);
    } else {
      if (markersRef.current.deliveryBoy) {
        markersRef.current.deliveryBoy.remove();
        markersRef.current.deliveryBoy = null;
      }
      if (markersRef.current.riderAccuracy) {
        markersRef.current.riderAccuracy.remove();
        markersRef.current.riderAccuracy = null;
      }
    }

    // 4d. Leg 1 Polyline (Rider -> Vendor Shop Pickup)
    if (routeGeometry.pickupLeg && routeGeometry.pickupLeg.length >= 2) {
      if (routesRef.current.pickupLeg) {
        routesRef.current.pickupLeg.setLatLngs(routeGeometry.pickupLeg);
      } else {
        routesRef.current.pickupLeg = L.polyline(routeGeometry.pickupLeg, {
          color: '#f97316',
          weight: 5,
          opacity: 0.9
        }).addTo(map);
      }
    } else if (routesRef.current.pickupLeg) {
      routesRef.current.pickupLeg.remove();
      routesRef.current.pickupLeg = null;
    }

    // 4e. Leg 2 Polyline (Shop -> Customer OR Live Rider -> Customer)
    if (routeGeometry.deliveryLeg && routeGeometry.deliveryLeg.length >= 2) {
      const style = isPickedUp && normalizedRider
        ? { color: '#059669', weight: 5, opacity: 0.9, dashArray: null }
        : normalizedRider
        ? { color: '#4f46e5', weight: 4, opacity: 0.65, dashArray: '8, 8' }
        : { color: '#4f46e5', weight: 4.5, opacity: 0.85, dashArray: null };

      if (routesRef.current.deliveryLeg) {
        routesRef.current.deliveryLeg.setLatLngs(routeGeometry.deliveryLeg).setStyle(style);
      } else {
        routesRef.current.deliveryLeg = L.polyline(routeGeometry.deliveryLeg, style).addTo(map);
      }
    } else if (routesRef.current.deliveryLeg) {
      routesRef.current.deliveryLeg.remove();
      routesRef.current.deliveryLeg = null;
    }

    // 4f. Smart auto-fit bounds when endpoints/stage settle (without hijacking user zoom on every GPS tick)
    const stageSignature = `${resolvedVendor ? `${resolvedVendor.lat.toFixed(3)},${resolvedVendor.lng.toFixed(3)}` : ''}|${resolvedDelivery ? `${resolvedDelivery.lat.toFixed(3)},${resolvedDelivery.lng.toFixed(3)}` : ''}|${Boolean(normalizedRider)}|${isPickedUp}`;
    if (activePositions.length > 0 && hasFittedStageRef.current !== stageSignature) {
      hasFittedStageRef.current = stageSignature;
      if (activePositions.length === 1) {
        map.setView(activePositions[0], 16);
      } else {
        map.fitBounds(activePositions, { padding: [55, 55], maxZoom: 16 });
      }
    }
  }, [
    resolvedVendor,
    resolvedDelivery,
    normalizedRider,
    routeGeometry,
    vendorName,
    vendorLocation,
    deliveryAddress,
    deliveryBoyName,
    isPickedUp
  ]);

  // ── External Exact-Coordinate Google Maps Link ────────────────────────────
  const buildExternalUrl = () => {
    const shopToken = resolvedVendor ? `${resolvedVendor.lat},${resolvedVendor.lng}` : vendorLocation;
    const destToken = resolvedDelivery ? `${resolvedDelivery.lat},${resolvedDelivery.lng}` : deliveryAddress;

    if (normalizedRider && shopToken && destToken && !isPickedUp) {
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${normalizedRider.lat},${normalizedRider.lng}`)}&waypoints=${encodeURIComponent(shopToken)}&destination=${encodeURIComponent(destToken)}&travelmode=driving`;
    }
    if (normalizedRider && destToken && isPickedUp) {
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${normalizedRider.lat},${normalizedRider.lng}`)}&destination=${encodeURIComponent(destToken)}&travelmode=driving`;
    }
    if (shopToken && destToken) {
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(shopToken)}&destination=${encodeURIComponent(destToken)}&travelmode=driving`;
    }
    const fallback = destToken || shopToken;
    return fallback ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallback)}` : '';
  };

  const externalUrl = buildExternalUrl();
  const hasRouteContext = Boolean(resolvedVendor || vendorLocation || resolvedDelivery || deliveryAddress);

  return (
    <div className="rounded-3xl overflow-hidden border border-gray-200 shadow-lg bg-white">
      {/* Distance & ETA Banner */}
      {hasRouteContext && (
        <div className="px-4 pt-4 pb-3 border-b border-gray-100">
          {calcState === 'loading' && (
            <div className="flex items-center gap-2 text-xs text-gray-500 py-1">
              <Loader size={13} className="animate-spin text-brand" />
              <span>Resolving exact pickup &amp; delivery road route…</span>
            </div>
          )}

          {calcState === 'done' && routeMetrics && (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex items-center gap-3 bg-indigo-50 border border-indigo-200 rounded-2xl px-4 py-3 flex-1">
                  <div className="bg-indigo-100 p-2 rounded-xl flex-shrink-0">
                    <Ruler size={16} className="text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                      {routeMetrics.primaryLabel}
                    </p>
                    <p className="text-lg font-black text-indigo-700 leading-none">
                      {routeMetrics.km} <span className="text-sm font-semibold">km</span>
                    </p>
                    <p className="text-[10px] text-indigo-500 mt-0.5">
                      {routeMetrics.secondaryLabel || 'Road distance'}
                    </p>
                  </div>
                </div>

                <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 flex-1 border ${routeMetrics.eta.bg} ${routeMetrics.eta.border}`}>
                  <div className={`p-2 rounded-xl flex-shrink-0 ${routeMetrics.eta.bg}`}>
                    <Clock size={16} className={routeMetrics.eta.color} />
                  </div>
                  <div>
                    <p className={`text-[10px] font-black uppercase tracking-widest ${routeMetrics.eta.color} opacity-80`}>
                      Est. Travel Time
                    </p>
                    <p className={`text-lg font-black leading-none ${routeMetrics.eta.color}`}>
                      {routeMetrics.eta.label}
                    </p>
                    <p className={`text-[10px] mt-0.5 ${routeMetrics.eta.color} opacity-75`}>
                      {routeMetrics.isRoadRoute ? 'Exact road ETA' : 'Estimated drive time'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {calcState === 'error' && (
            <div className="flex items-center gap-2 text-xs text-orange-600 bg-orange-50 border border-orange-100 rounded-xl px-3 py-2">
              <AlertCircle size={13} />
              <span>Exact coordinates incomplete for one point. You can still view directions on Google Maps.</span>
              {externalUrl && (
                <a href={externalUrl} target="_blank" rel="noopener noreferrer" className="ml-auto underline text-blue-600 hover:text-blue-800 shrink-0">
                  Open Maps
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active Status Bar */}
      <div className="flex items-center justify-between gap-2 p-3 bg-gray-50 border-b border-gray-100 flex-wrap">
        <div className="flex items-center gap-2 text-xs text-gray-600 font-semibold px-2.5 py-1 bg-white border border-slate-200/80 rounded-xl shadow-xs">
          <span className={`w-2 h-2 rounded-full ${normalizedRider ? 'bg-orange-500 animate-pulse' : 'bg-emerald-500'}`} />
          <span>
            {normalizedRider
              ? isPickedUp
                ? 'Picked Up · En Route to Customer'
                : 'Rider Heading to Shop Pickup'
              : 'Road Route Plotted'}
          </span>
          {normalizedRider?.accuracy ? (
            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
              ±{normalizedRider.accuracy}m
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => recenterMap(true)}
            className="flex items-center gap-1 text-xs font-bold text-slate-700 border border-slate-200 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
          >
            <Crosshair size={12} /> Center Route
          </button>

          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs font-bold text-brand border border-brand/20 px-3 py-1.5 rounded-xl bg-white hover:bg-brand/5 transition-colors shadow-xs"
            >
              <ExternalLink size={11} />
              Maps Directions
            </a>
          )}
        </div>
      </div>

      {/* Interactive Leaflet Map Container */}
      <div className="relative h-[260px] sm:h-[360px]">
        <div ref={mapContainerRef} className="w-full h-full bg-slate-100" />

        {calcState === 'loading' && (
          <div className="absolute inset-0 bg-white/60 backdrop-blur-xs z-[500] flex flex-col items-center justify-center gap-2">
            <Loader size={30} className="animate-spin text-brand" />
            <p className="text-xs font-bold text-gray-600">Locking exact map coordinates…</p>
          </div>
        )}
      </div>

      {/* Legend & Coordinates Bar */}
      <div className="flex items-center justify-center gap-5 px-4 py-3 bg-white border-t border-gray-100 text-[10px] font-bold text-gray-500 flex-wrap uppercase tracking-wider">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
          Vendor Pickup
          {resolvedVendor && (
            <span className="font-mono text-slate-400 normal-case">
              ({resolvedVendor.lat.toFixed(4)}, {resolvedVendor.lng.toFixed(4)})
            </span>
          )}
        </div>
        {normalizedRider && (
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block animate-pulse" />
            Delivery Partner
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
          Destination
          {resolvedDelivery && (
            <span className="font-mono text-slate-400 normal-case">
              ({resolvedDelivery.lat.toFixed(4)}, {resolvedDelivery.lng.toFixed(4)})
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
