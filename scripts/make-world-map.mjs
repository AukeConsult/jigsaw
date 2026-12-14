// Makes the map of the countries the service gives the app (`functions/assets/world-map.json`, `GET /jigsaw-map`) from Natural Earth's countries (public domain,
// https://github.com/nvkelso/natural-earth-vector, `geojson/ne_50m_admin_0_countries.geojson`; download it yourself, it is not part of the repository).
// Run: node scripts/make-world-map.mjs <that file>
// Only the outlines and the two-letter code are kept, made simpler and rounded, so the file is small. The borders are as the source draws them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) {
  console.error('Say which file: node scripts/make-world-map.mjs ne_50m_admin_0_countries.geojson');
  process.exit(1);
}
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../functions/assets/world-map.json');

/** how far (in degrees) a point may be from the line that replaces it */
const TOLERANCE = 0.06;
/** an island smaller than this (in square degrees) is left out, unless it is all the country has */
const SMALLEST = 0.08;
/** what has no code of its own in the source, and the country it is drawn with; what is not here is left out */
const BY_NAME = { Somaliland: 'SO', 'N. Cyprus': 'CY' };

const distance = ([x, y], [ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

/** Douglas-Peucker: the points that are needed for the line to stay within the tolerance. */
function simpler(points, tolerance) {
  if (points.length < 3) return points;
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distance(points[i], points[0], points.at(-1));
    if (d > far) [far, at] = [d, i];
  }
  if (far <= tolerance) return [points[0], points.at(-1)];
  return [...simpler(points.slice(0, at + 1), tolerance).slice(0, -1), ...simpler(points.slice(at), tolerance)];
}

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;
const round = (n) => Math.round(n * 100) / 100;

const countries = new Map();
for (const feature of JSON.parse(readFileSync(source, 'utf8')).features) {
  const { ISO_A2_EH: iso, NAME: name } = feature.properties;
  const code = /^[A-Z]{2}$/.test(iso) ? iso : BY_NAME[name];
  if (!code) continue;
  const { type, coordinates } = feature.geometry;
  const rings = (type === 'Polygon' ? [coordinates] : coordinates).map((polygon) => polygon[0]); // (the outer ring: a hole is another country, which is drawn over it)
  countries.set(code, [...(countries.get(code) ?? []), ...rings]);
}

const made = [...countries]
  .map(([c, rings]) => {
    const largest = rings.reduce((a, b) => (area(b) > area(a) ? b : a));
    const kept = rings
      .filter((ring) => ring === largest || area(ring) >= SMALLEST)
      .map((ring) => {
        // (a ring ends where it began, so it is cut in two halves to be made simpler; a tiny one is kept as it is)
        const half = Math.floor(ring.length / 2);
        const thin = area(ring) < SMALLEST ? ring : [...simpler(ring.slice(0, half + 1), TOLERANCE).slice(0, -1), ...simpler(ring.slice(half), TOLERANCE)];
        return thin.slice(0, -1).flatMap(([x, y]) => [round(x), round(y)]);
      })
      .filter((flat) => flat.length >= 6);
    return { c, r: kept };
  })
  .filter((country) => country.r.length)
  .sort((a, b) => (a.c < b.c ? -1 : 1));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ countries: made }));
console.log(`${made.length} countries, ${Math.round(Buffer.byteLength(JSON.stringify({ countries: made })) / 1024)} KB: ${out}`);
