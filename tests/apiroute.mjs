// Unit test for the /api/route TomTom proxy — no browser, no Vercel, no
// network: global fetch is replaced by a fake TomTom.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const handler = require('../api/route.js');

const quiet = console.error;
console.error = () => {};

function res() {
  const r = { code: 0, headers: {}, body: undefined };
  r.status = c => { r.code = c; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.json = o => { r.body = o; return r; };
  r.end = () => r;
  return r;
}
const call = async (url, method = 'GET') => { const r = res(); await handler({ method, url }, r); return r; };
const ok = (name, cond, extra = '') => console.log(name + ':', cond ? 'OK' : 'FAIL ' + extra);

function decode(str) {
  let i = 0, lat = 0, lon = 0; const out = [];
  while (i < str.length) {
    let s = 0, v = 0, b;
    do { b = str.charCodeAt(i++) - 63; v |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
    lat += (v & 1) ? ~(v >> 1) : (v >> 1);
    s = 0; v = 0;
    do { b = str.charCodeAt(i++) - 63; v |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
    lon += (v & 1) ? ~(v >> 1) : (v >> 1);
    out.push([lon / 1e6, lat / 1e6]);
  }
  return out;
}

// Bergen → Lavik (drive) → Oppedal (ferry) → Ålesund (drive); progress only
// at a few points, like TomTom sends it
const P = [[5.32, 60.39], [5.40, 60.70], [5.53, 61.11], [5.565, 61.13], [5.60, 61.15], [5.90, 61.80], [6.15, 62.47]];
const ttRoute = {
  summary: { lengthInMeters: 230000, travelTimeInSeconds: 15000, trafficDelayInSeconds: 420, noTrafficTravelTimeInSeconds: 14400 },
  legs: [{ points: P.map(([lon, lat]) => ({ latitude: lat, longitude: lon })) }],
  sections: [
    { sectionType: 'FERRY', startPointIndex: 2, endPointIndex: 4 },
    { sectionType: 'IMPORTANT_ROAD_STRETCH', startPointIndex: 0, endPointIndex: 2, roadNumbers: [{ text: 'E39' }] },
  ],
  progress: [
    { pointIndex: 0, travelTimeInSeconds: 0, distanceInMeters: 0 },
    { pointIndex: 2, travelTimeInSeconds: 5800, distanceInMeters: 90000 },
    { pointIndex: 4, travelTimeInSeconds: 7000, distanceInMeters: 95000 },
    { pointIndex: 6, travelTimeInSeconds: 15000, distanceInMeters: 230000 },
  ],
};

let lastUrl = '', reply = { status: 200, body: { routes: [ttRoute] } };
globalThis.fetch = async url => {
  lastUrl = String(url);
  return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
};

// 1. no key → 503, so the app falls back without retrying
delete process.env.TOMTOM_KEY;
let r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('no key answers 503', r.code === 503, r.code);
process.env.TOMTOM_KEY = 'test-key';

// 2. bad input is refused before anything is sent to TomTom
lastUrl = '';
for (const u of ['/api/route', '/api/route?locs=60.39,5.32', '/api/route?locs=abc:def',
  '/api/route?locs=60.39,5.32:62.47,6.15&avoid=everything', '/api/route?locs=60.39,5.32:62.47,6.15&alt=9',
  '/api/route?locs=60.39,5.32:62.47,6.15&departAt=tomorrow',
  '/api/route?locs=60.39,5.32:62.47,6.15&departAt=2026-12-18T08:00&arriveAt=2026-12-18T12:00']) {
  r = await call(u);
  if (r.code !== 400) { ok('rejects ' + u, false, r.code); }
}
ok('rejects bad input without calling TomTom', lastUrl === '');
r = await call('/api/route?locs=60.39,5.32:62.47,6.15', 'POST');
ok('only GET', r.code === 405, r.code);

// 3. a normal request: traffic on, time passed through, key server-side
r = await call('/api/route?locs=60.39,5.32:62.47,6.15&alt=3&departAt=2026-12-18T16:30');
const q = new URL(lastUrl).searchParams;
ok('asks TomTom with traffic and the departure time',
  q.get('traffic') === 'true' && q.get('departAt') === '2026-12-18T16:30:00' && q.get('maxAlternatives') === '3' &&
  q.getAll('sectionType').includes('ferry') && q.getAll('extendedRouteRepresentation').includes('travelTime'), lastUrl);
ok('key stays on the server', q.get('key') === 'test-key' && !JSON.stringify(r.body).includes('test-key'));
ok('never cached', r.headers['Cache-Control'] === 'no-store');
await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('defaults to leaving now', new URL(lastUrl).searchParams.get('departAt') === 'now');
await call('/api/route?locs=60.39,5.32:62.47,6.15&arriveAt=2026-12-18T12:00');
const qa = new URL(lastUrl).searchParams;
ok('arrive-by is passed as arriveAt', qa.get('arriveAt') === '2026-12-18T12:00:00' && !qa.has('departAt'));

// 4. the answer has the app's OSRM shape
const rt = r.body.routes[0];
const steps = rt.legs[0].steps;
ok('code Ok', r.body.code === 'Ok', r.body.code);
ok('drive / ferry / drive steps', steps.map(s => s.mode).join() === 'driving,ferry,driving', steps.map(s => s.mode).join());
ok('step times follow TomTom progress', steps[0].duration === 5800 && steps[1].duration === 1200 && steps[2].duration === 8000,
  steps.map(s => s.duration).join());
ok('step times add up to the total', steps.reduce((a, s) => a + s.duration, 0) === rt.duration && rt.duration === 15000);
ok('distances add up', steps.reduce((a, s) => a + s.distance, 0) === 230000, steps.map(s => s.distance).join());
const fg = decode(steps[1].geometry);
ok('ferry geometry is the crossing', fg.length === 3 && Math.abs(fg[0][0] - 5.53) < 1e-6 && Math.abs(fg[2][1] - 61.15) < 1e-6, JSON.stringify(fg));
ok('overview geometry encoded', decode(rt.geometry).length === P.length);
ok('traffic delay reported', rt.trafficDelay === 420 && rt.noTrafficDuration === 14400);
ok('road summary from TomTom', rt.legs[0].summary === 'E39', rt.legs[0].summary);

// 5. sparse progress: in-between points are interpolated, not zero
const sparse = { ...ttRoute, progress: [{ pointIndex: 0, travelTimeInSeconds: 0 }, { pointIndex: 6, travelTimeInSeconds: 15000 }] };
reply = { status: 200, body: { routes: [sparse] } };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
const ss = r.body.routes[0].legs[0].steps;
ok('interpolates sparse progress', ss.every(s => s.duration > 0) && ss.reduce((a, s) => a + s.duration, 0) === 15000,
  ss.map(s => s.duration).join());

// 6. no ferry on the route → one driving step
reply = { status: 200, body: { routes: [{ ...ttRoute, sections: [] }] } };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15&avoid=ferries');
ok('ferry-free route is one step', r.body.routes[0].legs[0].steps.length === 1 && new URL(lastUrl).searchParams.get('avoid') === 'ferries');

// 7. TomTom errors map to codes the app understands
reply = { status: 403, body: { detailedError: { message: 'Developer Over Qps / quota limit' } } };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('quota → 429', r.code === 429, r.code);
reply = { status: 403, body: { detailedError: { message: 'Forbidden' } } };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('refused key → 502', r.code === 502, r.code);
reply = { status: 400, body: { detailedError: { code: 'NO_ROUTE_FOUND', message: 'No route found.' } } };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('no route is an answer, not an error', r.code === 200 && r.body.code === 'NoRoute', r.code);
globalThis.fetch = async () => { throw new Error('ECONNRESET'); };
r = await call('/api/route?locs=60.39,5.32:62.47,6.15');
ok('TomTom unreachable → 502', r.code === 502, r.code);

console.error = quiet;
