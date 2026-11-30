/** Groups complaints within 150 m of each other into hotspots (greedy single-link clustering). */
export type Point = { id: number; tracking_id: string; lat: number; lng: number; [k: string]: any };

export const RADIUS_M = 150;

export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function level(n: number): 'Critical' | 'High' | 'Watch' {
  return n >= 10 ? 'Critical' : n >= 5 ? 'High' : 'Watch';
}

export function cluster<T extends Point>(points: T[], radius = RADIUS_M) {
  const groups: T[][] = [];
  const seen = new Set<number>();
  for (const p of points) {
    if (seen.has(p.id)) continue;
    const group: T[] = [p];
    seen.add(p.id);
    // grow the group: anything within radius of any member joins
    for (let i = 0; i < group.length; i++) {
      for (const other of points) {
        if (seen.has(other.id)) continue;
        if (haversine(group[i], other) <= radius) {
          group.push(other);
          seen.add(other.id);
        }
      }
    }
    groups.push(group);
  }
  return groups
    .map((g) => {
      const lat = g.reduce((s, p) => s + p.lat, 0) / g.length;
      const lng = g.reduce((s, p) => s + p.lng, 0) / g.length;
      return { key: g.map((p) => p.id).sort((a, b) => a - b)[0], lat, lng, n: g.length, level: level(g.length), items: g };
    })
    .sort((a, b) => b.n - a.n);
}
