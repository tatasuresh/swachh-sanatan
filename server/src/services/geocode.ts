/** OpenStreetMap Nominatim geocoding (no key needed). Results are cached in memory. */
const UA = 'SwachhSanatan/1.0 (civic reporting prototype)';
const cache = new Map<string, unknown>();
let last = 0;

async function get(url: string): Promise<any> {
  if (cache.has(url)) return cache.get(url);
  const wait = Math.max(0, last + 1100 - Date.now()); // Nominatim policy: max 1 request/second
  if (wait) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`geocode ${res.status}`);
    const data = await res.json();
    cache.set(url, data);
    return data;
  } finally {
    clearTimeout(t);
  }
}

const shortAddress = (a: any, display: string) => {
  if (!a) return display.split(',').slice(0, 3).join(',').trim();
  const parts = [a.amenity || a.shop || a.building || a.highway || a.leisure, a.road, a.neighbourhood || a.suburb, a.city || a.town || a.village || a.county]
    .filter(Boolean)
    .filter((v: string, i: number, arr: string[]) => arr.indexOf(v) === i);
  return parts.slice(0, 4).join(', ') || display.split(',').slice(0, 3).join(',');
};

export async function reverseGeocode(lat: number, lng: number, lang = 'en'): Promise<string> {
  try {
    const d = await get(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&zoom=18&addressdetails=1&accept-language=${lang},en`);
    return shortAddress(d.address, d.display_name || '');
  } catch {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
}

export async function searchPlace(query: string, near?: { lat: number; lng: number } | null, lang = 'en') {
  const params = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '1', countrycodes: 'in', 'accept-language': `${lang},en` });
  if (near) {
    const d = 0.08; // ~9 km box around the citizen, preferred but not exclusive
    params.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
  }
  try {
    let r = await get(`https://nominatim.openstreetmap.org/search?${params}`);
    if ((!r || !r.length) && near) {
      params.delete('viewbox');
      r = await get(`https://nominatim.openstreetmap.org/search?${params}`);
    }
    if (!r?.length) return null;
    return { lat: Number(r[0].lat), lng: Number(r[0].lon), address: shortAddress(r[0].address, r[0].display_name) };
  } catch {
    return null;
  }
}
