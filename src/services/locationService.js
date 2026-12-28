// ============================================================================
// FarmForUs Location Service — High-Precision GPS, Geocoding & Road Routing
// ============================================================================

// In-memory cache for reverse-geocoded coordinates (rounded to ~11m precision)
const reverseGeocodeCache = new Map();
const forwardGeocodeCache = new Map();
const roadRouteCache = new Map();

/**
 * Validates and normalizes any coordinate representation into { lat, lng, accuracy? }.
 */
export function normalizeCoords(input) {
  if (!input) return null;
  if (typeof input === 'string') {
    const match = input.match(/(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)/);
    if (match) {
      const lat = parseFloat(match[1]);
      const lng = parseFloat(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
        return { lat, lng };
      }
    }
    return null;
  }
  if (Array.isArray(input) && input.length >= 2) {
    const lat = Number(input[0]);
    const lng = Number(input[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
      return { lat, lng };
    }
    return null;
  }
  if (typeof input === 'object') {
    const lat = Number(input.lat ?? input.latitude);
    const lng = Number(input.lng ?? input.lon ?? input.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
      return {
        lat,
        lng,
        accuracy: Number.isFinite(Number(input.accuracy)) ? Number(input.accuracy) : undefined,
        heading: Number.isFinite(Number(input.heading)) ? Number(input.heading) : undefined,
        speed: Number.isFinite(Number(input.speed)) ? Number(input.speed) : undefined,
        updatedAt: input.updatedAt || input.timestamp || undefined
      };
    }
  }
  return null;
}

/**
 * Acquires the highest-precision GPS position available using multi-sample watchPosition.
 * Monitors the GPS hardware stream for up to maxWaitMs to collect the finest satellite/Wi-Fi fix.
 */
export async function getPreciseCurrentPosition(options = {}) {
  const {
    targetAccuracyMeters = 25,
    maxWaitMs = 7000,
    timeout = 14000
  } = options;

  if (!navigator.geolocation) {
    throw new Error('Geolocation is not supported by your browser.');
  }

  return new Promise((resolve, reject) => {
    let watchId = null;
    let timer = null;
    let hardTimeout = null;
    let bestPosition = null;
    let hasResolved = false;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (hardTimeout) {
        clearTimeout(hardTimeout);
        hardTimeout = null;
      }
    };

    const finish = (pos) => {
      if (hasResolved) return;
      hasResolved = true;
      cleanup();

      const { latitude, longitude, accuracy, heading, speed } = pos.coords;
      resolve({
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
        accuracy: Math.round(accuracy || 0),
        heading: Number.isFinite(heading) ? heading : null,
        speed: Number.isFinite(speed) ? speed : null,
        isCoarse: (accuracy || 0) > 150,
        timestamp: pos.timestamp || Date.now()
      });
    };

    hardTimeout = setTimeout(() => {
      if (!hasResolved) {
        if (bestPosition) {
          finish(bestPosition);
        } else {
          cleanup();
          navigator.geolocation.getCurrentPosition(
            (pos) => finish(pos),
            (err) => reject(formatGeolocationError(err)),
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
          );
        }
      }
    }, timeout);

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy || 99999;

          if (!bestPosition || acc < (bestPosition.coords.accuracy || 99999)) {
            bestPosition = pos;
          }

          if (acc <= targetAccuracyMeters) {
            finish(pos);
            return;
          }

          if (!timer) {
            timer = setTimeout(() => {
              if (bestPosition) {
                finish(bestPosition);
              }
            }, maxWaitMs);
          }
        },
        (err) => {
          if (!bestPosition) {
            navigator.geolocation.getCurrentPosition(
              (pos) => finish(pos),
              () => {
                cleanup();
                reject(formatGeolocationError(err));
              },
              { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
            );
          } else {
            finish(bestPosition);
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout
        }
      );
    } catch (e) {
      cleanup();
      reject(new Error('Failed to initiate GPS location stream: ' + e.message));
    }
  });
}

function formatGeolocationError(error) {
  switch (error.code) {
    case 1:
      return new Error('Location permission denied. Please allow location access in your browser.');
    case 2:
      return new Error('Location signal unavailable. Ensure GPS / Wi-Fi location is enabled.');
    case 3:
      return new Error('Location request timed out. Please drag the pin on the map to mark your exact spot.');
    default:
      return new Error(error.message || 'Unable to detect your precise location.');
  }
}

function isGenericAdminName(name, city, state) {
  if (!name || typeof name !== 'string') return true;
  const lower = name.trim().toLowerCase();
  const cityLower = (city || '').trim().toLowerCase();
  const stateLower = (state || '').trim().toLowerCase();

  if (!lower) return true;
  if (lower === cityLower || lower === stateLower) return true;
  if (
    lower.endsWith(' urban') ||
    lower.endsWith(' rural') ||
    lower.endsWith(' district') ||
    lower.endsWith(' division') ||
    lower.endsWith(' mandal')
  ) {
    return true;
  }
  if (lower === 'nigeria' || lower === 'india' || lower === 'unnamed road') return true;
  return false;
}

async function fetchNominatimRaw(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=18&addressdetails=1&accept-language=en`;
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * High-precision reverse geocoding returning exact tagged street/building/landmark info
 * without fabricating synthetic house numbers.
 */
export async function reverseGeocodePrecise(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
    throw new Error('Valid latitude and longitude numbers are required');
  }

  const exactLat = Number(lat.toFixed(6));
  const exactLng = Number(lng.toFixed(6));
  const cacheKey = `${exactLat.toFixed(4)},${exactLng.toFixed(4)}`;
  if (reverseGeocodeCache.has(cacheKey)) {
    return { ...reverseGeocodeCache.get(cacheKey), lat: exactLat, lng: exactLng };
  }

  try {
    const data = await fetchNominatimRaw(exactLat, exactLng);
    if (!data) {
      throw new Error('Failed to reach reverse geocode provider');
    }

    const addr = data.address || {};
    const doorParts = [
      addr.house_number,
      addr.house_name,
      addr.flat,
      addr.apartment,
      addr.unit,
      addr.building
    ].filter(Boolean);
    const doorNumber = [...new Set(doorParts)].join(', ');

    const city = addr.city || addr.town || addr.village || addr.municipality || addr.county || '';
    const state = addr.state || '';
    const zipCode = addr.postcode || '';
    const country = addr.country || 'Nigeria';

    let road = addr.road || addr.street || addr.residential || addr.pedestrian || addr.footway || addr.path || '';
    if (isGenericAdminName(road, city, state)) {
      road = '';
    }

    let landmark = addr.amenity || addr.shop || addr.landmark || addr.commercial || addr.leisure || '';
    if (isGenericAdminName(landmark, city, state)) {
      landmark = '';
    }

    let locality = addr.suburb || addr.neighbourhood || addr.quarter || addr.subdistrict || '';
    if (isGenericAdminName(locality, city, state)) {
      locality = '';
    }

    // Build clean, factual street line using only verified OpenStreetMap tags
    const streetParts = [];
    if (doorNumber) streetParts.push(doorNumber);
    if (road && !streetParts.some((p) => p.toLowerCase().includes(road.toLowerCase()))) {
      streetParts.push(road);
    }
    if (landmark && !streetParts.some((p) => p.toLowerCase().includes(landmark.toLowerCase()))) {
      streetParts.push(`Near ${landmark}`);
    }
    if (locality && !streetParts.some((p) => p.toLowerCase().includes(locality.toLowerCase()))) {
      streetParts.push(locality);
    }

    const street =
      streetParts.length > 0
        ? streetParts.join(', ')
        : data.name || (city ? `${city} (${exactLat.toFixed(5)}, ${exactLng.toFixed(5)})` : `${exactLat.toFixed(5)}, ${exactLng.toFixed(5)}`);

    const shortParts = [road || landmark || locality, city].filter(Boolean);
    const shortLabel =
      shortParts.length > 0
        ? [...new Set(shortParts)].join(', ')
        : `${exactLat.toFixed(4)}°, ${exactLng.toFixed(4)}°`;

    const displayParts = [street, city, state, zipCode, country]
      .map((s) => (s || '').trim())
      .filter(Boolean);
    const dedupedDisplay = [];
    for (const part of displayParts) {
      if (!dedupedDisplay.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
        dedupedDisplay.push(part);
      }
    }

    const result = {
      doorNumber,
      houseNumber: doorNumber,
      street,
      road,
      landmark,
      locality,
      areaName: locality || road || landmark || city || 'Pin Location',
      city: city || '',
      state,
      zipCode,
      country,
      shortLabel,
      displayName: dedupedDisplay.join(', '),
      lat: exactLat,
      lng: exactLng
    };

    reverseGeocodeCache.set(cacheKey, result);
    return result;
  } catch (error) {
    console.warn('Reverse geocoding fallback:', error.message);
    const fallbackLabel = `${exactLat.toFixed(5)}, ${exactLng.toFixed(5)}`;
    return {
      doorNumber: '',
      houseNumber: '',
      street: `Pinned Location (${fallbackLabel})`,
      road: '',
      landmark: '',
      locality: '',
      areaName: 'Pinned Location',
      city: '',
      state: '',
      zipCode: '',
      country: 'Nigeria',
      shortLabel: fallbackLabel,
      displayName: `Pinned Location (${fallbackLabel})`,
      lat: exactLat,
      lng: exactLng
    };
  }
}

/**
 * Searches OSM Nominatim with cleaned/progressive queries so synthetic prefixes don't break lookups.
 */
export async function forwardGeocodeAddress(queryStr) {
  if (!queryStr || typeof queryStr !== 'string' || !queryStr.trim()) {
    return [];
  }

  const trimmed = queryStr.trim();
  const explicitCoords = normalizeCoords(trimmed);
  if (explicitCoords) {
    return [
      {
        lat: explicitCoords.lat,
        lng: explicitCoords.lng,
        displayName: trimmed,
        name: trimmed,
        address: {}
      }
    ];
  }

  // Strip synthetic artifacts from legacy saved addresses before querying Nominatim
  const cleanedQuery = trimmed
    .replace(/House\s*No\.?\s*\d+[A-Za-z\-]*,?\s*/gi, '')
    .replace(/Current Location,?\s*/gi, '')
    .replace(/\bMain Road Area,?\s*/gi, '')
    .replace(/\bCentral Area,?\s*/gi, '')
    .replace(/\(\s*-?\d+\.\d+°?[,\s]+-?\d+\.\d+°?\s*\)/g, '')
    .replace(/,\s*,+/g, ',')
    .replace(/^,\s*|\s*,$/g, '')
    .trim();

  const candidateQueries = [trimmed];
  if (cleanedQuery && cleanedQuery !== trimmed) {
    candidateQueries.push(cleanedQuery);
  }
  const commaParts = (cleanedQuery || trimmed)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (commaParts.length >= 2) {
    candidateQueries.push(commaParts.slice(-3).join(', '));
    candidateQueries.push(commaParts.slice(-2).join(', '));
  }

  for (const candidate of [...new Set(candidateQueries)]) {
    if (!candidate) continue;
    const cacheKey = candidate.toLowerCase();
    if (forwardGeocodeCache.has(cacheKey)) {
      const cached = forwardGeocodeCache.get(cacheKey);
      if (cached.length > 0) return cached;
      continue;
    }

    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(candidate)}&format=jsonv2&limit=5&addressdetails=1&accept-language=en`;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) continue;
      const data = await res.json();
      const mapped = (data || []).map((item) => ({
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        displayName: item.display_name,
        name: item.name,
        address: item.address || {}
      }));
      forwardGeocodeCache.set(cacheKey, mapped);
      if (mapped.length > 0) {
        return mapped;
      }
    } catch (err) {
      console.warn('Forward geocoding error for:', candidate, err.message);
    }
  }

  return [];
}

/**
 * Calculates geodesic distance in km between two GPS coordinates using Haversine formula.
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Fetches exact street-level route geometry, road distance, and travel time from OSRM.
 * Falls back cleanly to straight-line geodesic estimate if routing network is unavailable.
 *
 * @param {Array<{ lat: number, lng: number }>} waypoints
 */
export async function fetchRoadRoute(waypoints = []) {
  const validPoints = waypoints.map((wp) => normalizeCoords(wp)).filter(Boolean);
  if (validPoints.length < 2) return null;

  const cacheKey = validPoints
    .map((pt) => `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`)
    .join(';');

  if (roadRouteCache.has(cacheKey)) {
    return roadRouteCache.get(cacheKey);
  }

  const coordString = validPoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson&steps=false`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();

    if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes[0]) {
      const route = data.routes[0];
      const coordsLatLng = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
      const distanceKm = Number((route.distance / 1000).toFixed(2));
      const durationMinutes = Math.max(1, Math.round(route.duration / 60));

      const result = {
        coordinates: coordsLatLng.length >= 2 ? coordsLatLng : validPoints.map((p) => [p.lat, p.lng]),
        distanceKm,
        durationMinutes,
        isRoadRoute: true
      };
      roadRouteCache.set(cacheKey, result);
      return result;
    }
  } catch (err) {
    console.warn('OSRM routing fallback to direct path:', err.message);
  }

  // Fallback: geodesic path with realistic city road multiplier
  let straightKm = 0;
  for (let i = 0; i < validPoints.length - 1; i += 1) {
    straightKm += calculateDistanceKm(
      validPoints[i].lat,
      validPoints[i].lng,
      validPoints[i + 1].lat,
      validPoints[i + 1].lng
    );
  }
  const estimatedRoadKm = Number((straightKm * 1.3).toFixed(2));
  const durationMinutes = Math.max(2, Math.round((estimatedRoadKm / 28) * 60));
  return {
    coordinates: validPoints.map((p) => [p.lat, p.lng]),
    distanceKm: estimatedRoadKm,
    durationMinutes,
    isRoadRoute: false
  };
}
