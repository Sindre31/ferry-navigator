// TomTom routing proxy for Ferry Navigator (Vercel serverless function).
//
// GET /api/route?locs=lat,lon:lat,lon[:lat,lon…][&alt=3][&avoid=ferries]
//               [&departAt=YYYY-MM-DDTHH:MM | &arriveAt=YYYY-MM-DDTHH:MM]
//
// Keeps the TomTom key on the server (env TOMTOM_KEY) and answers in the same
// shape the app already uses for OSRM: {code:'Ok', routes:[{duration,
// distance, geometry, legs:[{summary, steps:[{mode, duration, distance,
// geometry}]}]}]}, with geometries as polyline6 strings. Durations include
// TomTom's traffic model for the requested time — historic for a future
// departure, live for now.
//
// Times without an offset are read by TomTom in the origin's (resp. the
// destination's) time zone, so the app can send plain Oslo wall-clock time.
//
// Status codes the app acts on: 503 = no key configured, 502 = TomTom refused
// the key or failed, 429 = quota, 400 = bad request. Each makes the app fall
// back to Google/OSRM.

const TT = 'https://api.tomtom.com/routing/1/calculateRoute/';
const AVOID = new Set(['ferries', 'tollRoads', 'motorways']);
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/;
const OVERVIEW_POINTS = 300;

// ── polyline6 (same encoding OSRM returns with geometries=polyline6) ─────
function encodeNum(v, out) {
  v = v < 0 ? ~(v << 1) : v << 1;
  while (v >= 0x20) { out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63)); v >>= 5; }
  out.push(String.fromCharCode(v + 63));
}
function encodePolyline(pts) { // pts: [[lon,lat],…]
  const out = [];
  let pLat = 0, pLon = 0;
  for (const [lon, lat] of pts) {
    const la = Math.round(lat * 1e6), lo = Math.round(lon * 1e6);
    encodeNum(la - pLat, out); encodeNum(lo - pLon, out);
    pLat = la; pLon = lo;
  }
  return out.join('');
}

function haversine(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// TomTom reports progress (time, distance) only at some points; the rest are
// interpolated along the polyline, as its documentation prescribes
function progressAt(pts, progress, total) {
  const n = pts.length;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  const known = (progress || [])
    .filter(p => p && Number.isInteger(p.pointIndex) && p.pointIndex >= 0 && p.pointIndex < n)
    .sort((a, b) => a.pointIndex - b.pointIndex);
  if (!known.length || known[0].pointIndex !== 0) known.unshift({ pointIndex: 0, travelTimeInSeconds: 0, distanceInMeters: 0 });
  const last = known[known.length - 1];
  if (last.pointIndex !== n - 1)
    known.push({ pointIndex: n - 1, travelTimeInSeconds: total.time, distanceInMeters: total.dist });
  const t = new Array(n), d = new Array(n);
  for (let k = 0; k < known.length - 1; k++) {
    const a = known[k], b = known[k + 1];
    const ta = a.travelTimeInSeconds ?? 0, tb = b.travelTimeInSeconds ?? ta;
    const da = a.distanceInMeters ?? cum[a.pointIndex], db = b.distanceInMeters ?? cum[b.pointIndex];
    const span = cum[b.pointIndex] - cum[a.pointIndex];
    for (let i = a.pointIndex; i <= b.pointIndex; i++) {
      const f = span > 0 ? (cum[i] - cum[a.pointIndex]) / span : (b.pointIndex === a.pointIndex ? 0 : (i - a.pointIndex) / (b.pointIndex - a.pointIndex));
      t[i] = ta + (tb - ta) * f;
      d[i] = da + (db - da) * f;
    }
  }
  return { t, d };
}

function roadSummary(sections) {
  const names = [];
  for (const s of sections || []) {
    if (s.sectionType !== 'IMPORTANT_ROAD_STRETCH') continue;
    for (const rn of s.roadNumbers || []) {
      const v = typeof rn === 'string' ? rn : rn && rn.text;
      if (v && !names.includes(v)) names.push(v);
    }
    if (!(s.roadNumbers || []).length) {
      const v = s.streetName && (s.streetName.text || s.streetName);
      if (typeof v === 'string' && v && !names.includes(v)) names.push(v);
    }
    if (names.length >= 3) break;
  }
  return names.join(', ');
}

// One TomTom route → the app's OSRM-shaped route
function convertRoute(rt) {
  const pts = [];
  for (const leg of rt.legs || []) for (const p of leg.points || []) pts.push([p.longitude, p.latitude]);
  const sum = rt.summary || {};
  const total = { time: sum.travelTimeInSeconds || 0, dist: sum.lengthInMeters || 0 };
  if (pts.length < 2) return null;
  const { t, d } = progressAt(pts, rt.progress, total);

  const ferries = (rt.sections || [])
    .filter(s => s.sectionType === 'FERRY')
    .map(s => [Math.max(0, s.startPointIndex | 0), Math.min(pts.length - 1, s.endPointIndex | 0)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);

  const steps = [];
  const push = (mode, a, b) => {
    if (b <= a) return;
    steps.push({
      mode, name: '',
      duration: Math.max(0, Math.round(t[b] - t[a])),
      distance: Math.max(0, Math.round(d[b] - d[a])),
      geometry: encodePolyline(pts.slice(a, b + 1)),
    });
  };
  let at = 0;
  for (const [a, b] of ferries) {
    if (a < at) continue;
    push('driving', at, a);
    push('ferry', a, b);
    at = b;
  }
  push('driving', at, pts.length - 1);

  const stride = Math.max(1, Math.ceil(pts.length / OVERVIEW_POINTS));
  const overview = pts.filter((_, i) => i % stride === 0);
  if (overview[overview.length - 1] !== pts[pts.length - 1]) overview.push(pts[pts.length - 1]);

  return {
    duration: total.time,
    distance: total.dist,
    trafficDelay: sum.trafficDelayInSeconds || 0,
    noTrafficDuration: sum.noTrafficTravelTimeInSeconds ?? null,
    source: 'tomtom',
    geometry: encodePolyline(overview),
    legs: [{ summary: roadSummary(rt.sections), steps }],
  };
}

function parseLocs(s) {
  const parts = String(s || '').split(':');
  if (parts.length < 2 || parts.length > 6) return null;
  const out = [];
  for (const p of parts) {
    const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(p);
    if (!m) return null;
    const lat = +m[1], lon = +m[2];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    out.push(lat.toFixed(6) + ',' + lon.toFixed(6));
  }
  return out.join(':');
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).end();
    return;
  }
  const key = process.env.TOMTOM_KEY;
  if (!key) { res.status(503).json({ code: 'NoKey' }); return; }

  const q = new URL(req.url, 'http://x').searchParams;
  const locs = parseLocs(q.get('locs'));
  const alt = q.get('alt') == null ? 0 : Number(q.get('alt'));
  const avoid = q.get('avoid');
  const departAt = q.get('departAt'), arriveAt = q.get('arriveAt');
  if (!locs || !Number.isInteger(alt) || alt < 0 || alt > 5 ||
      (avoid && !AVOID.has(avoid)) ||
      (departAt && departAt !== 'now' && !TIME.test(departAt)) ||
      (arriveAt && !TIME.test(arriveAt)) || (departAt && arriveAt)) {
    res.status(400).json({ code: 'InvalidInput' });
    return;
  }

  const p = new URLSearchParams({
    key, traffic: 'true', travelMode: 'car', routeType: 'fastest', language: 'nb-NO',
    computeTravelTimeFor: 'all',
  });
  for (const s of ['ferry', 'importantRoadStretch']) p.append('sectionType', s);
  for (const e of ['travelTime', 'distance']) p.append('extendedRouteRepresentation', e);
  if (alt) p.set('maxAlternatives', String(alt));
  if (avoid) p.set('avoid', avoid);
  // TomTom rejects a time without seconds ("Invalid departure time value")
  const sec = t => t.length === 16 ? t + ':00' : t;
  if (arriveAt) p.set('arriveAt', sec(arriveAt));
  else p.set('departAt', departAt && departAt !== 'now' ? sec(departAt) : 'now');

  let r, body;
  try {
    r = await fetch(TT + locs + '/json?' + p.toString());
    body = await r.json().catch(() => null);
  } catch (e) {
    console.error('[ferrynav] tomtom unreachable:', e && e.message);
    res.status(502).json({ code: 'Upstream' });
    return;
  }
  if (r.status === 429 || r.status === 403 && /quota|limit/i.test(JSON.stringify(body || ''))) {
    res.status(429).json({ code: 'Quota' });
    return;
  }
  if (r.status === 400 && body && /no route|cannot be found|NO_ROUTE_FOUND|MAP_MATCHING_FAILURE/i.test(JSON.stringify(body))) {
    // a valid request without a drivable route: "no route" is an answer
    res.status(200).json({ code: 'NoRoute', routes: [] });
    return;
  }
  if (!r.ok || !body) {
    const msg = body && (body.error?.description || body.detailedError?.message || body.errorText) || '';
    console.error('[ferrynav] tomtom', r.status, String(msg).slice(0, 200));
    res.status(r.status === 400 ? 400 : 502).json({ code: 'Upstream', status: r.status });
    return;
  }
  const routes = (body.routes || []).map(convertRoute).filter(Boolean);
  res.status(200).json({ code: routes.length ? 'Ok' : 'NoRoute', routes });
};

module.exports.convertRoute = convertRoute;
module.exports.encodePolyline = encodePolyline;
