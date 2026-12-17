// TomTom base map + traffic layer: used when /api/config hands out a map
// key, remembered for the next visit, Kartverket otherwise; always the light style.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch();
const errors = [];
const BASE = 'http://127.0.0.1:8741/index.html';
const oslo = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(d);
const LINK = BASE + '?' + new URLSearchParams({
  fra: 'Bergen', fra_p: '60.39000,5.32000', til: 'Ålesund', til_p: '62.47000,6.15000',
  dato: oslo(new Date(Date.now() + 864e5)), modus: 'leave', tid: '480', buffer: '5' });

const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
let cfg = 'undefined';
await ctx.addInitScript(() => { const c = sessionStorage.getItem('cfg'); if (c !== null) window.__mapcfg = JSON.parse(c); });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message));

async function load(mapcfg, theme) {
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.evaluate(([c, t]) => {
    if (c === undefined) sessionStorage.removeItem('cfg'); else sessionStorage.setItem('cfg', JSON.stringify(c));
    localStorage.setItem('fn_theme', t);
  }, [mapcfg, theme]);
  await p.goto(LINK, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => [...document.querySelectorAll('div')].some(e => e.style.fontSize === '46px'), null, { timeout: 15000 });
  await p.waitForTimeout(300);
  return p.evaluate(() => {
    const t = window.__tiles || [];
    return { all: t.map(x => x.url), on: t.filter(x => x.on).map(x => ({ url: x.url, opts: x.opts })) };
  });
}
const host = u => u.includes('cache.kartverket.no') ? 'kartverket' : u.includes('tile.openstreetmap.org') ? 'osm' : u.includes('/traffic/') ? 'traffic' : u.includes('api.tomtom.com/map') ? 'tomtom' : u;
const kinds = list => list.map(x => host(x.url || x)).sort().join('+');

// 1. no map key on the deployment → Kartverket, as before
let t = await load(undefined, 'light');
console.log('no key → Kartverket:', kinds(t.on) === 'kartverket' ? 'OK' : 'FAIL ' + kinds(t.on));
console.log('colour map (topo, not grey):', t.on.some(x => x.url.includes('/topo/default/')) ? 'OK' : 'FAIL ' + JSON.stringify(t.on));

// 2. key handed out → TomTom light + traffic flow, Kartverket taken down
t = await load({ tomtomMapKey: 'map-key' }, 'light');
const base = t.on.find(x => host(x.url) === 'tomtom'), traffic = t.on.find(x => host(x.url) === 'traffic');
console.log('key → TomTom + traffic:', kinds(t.on) === 'tomtom+traffic' ? 'OK' : 'FAIL ' + kinds(t.on));
console.log('light style:', base && base.url.includes('/basic/main/') && traffic.url.includes('/flow/relative0/') ? 'OK' : 'FAIL ' + JSON.stringify(t.on));
console.log('key + 512 px tiles:', base && base.url.includes('key=map-key') && traffic.url.includes('key=map-key') &&
  base.opts.tileSize === 512 && base.opts.zoomOffset === -1 ? 'OK' : 'FAIL');
console.log('traffic drawn above the map:', traffic && traffic.opts.zIndex > 1 ? 'OK' : 'FAIL');
console.log('TomTom credited:', base && base.opts.attribution === '© TomTom' ? 'OK' : 'FAIL');

// 3. next visit draws TomTom straight away — no Kartverket detour
t = await load({ tomtomMapKey: 'map-key' }, 'light');
console.log('remembered key → no Kartverket flash:', !t.all.some(u => host(u) === 'kartverket') ? 'OK' : 'FAIL ' + kinds(t.all));

// 4. an old dark-mode choice left in storage no longer matters
t = await load({ tomtomMapKey: 'map-key' }, 'dark');
console.log('old dark setting ignored:', t.on.some(x => x.url.includes('/basic/main/')) && t.on.some(x => x.url.includes('/flow/relative0/')) ? 'OK' : 'FAIL ' + JSON.stringify(t.on.map(x => x.url)));

// 5. key removed from the deployment → back to Kartverket
t = await load({ tomtomMapKey: null }, 'light');
console.log('key removed → Kartverket again:', kinds(t.on) === 'kartverket' ? 'OK' : 'FAIL ' + kinds(t.on));

// 6. offline (no answer at all) keeps the last known key
await load({ tomtomMapKey: 'map-key' }, 'light');
t = await load(undefined, 'light');
console.log('no answer keeps last key:', kinds(t.on) === 'tomtom+traffic' ? 'OK' : 'FAIL ' + kinds(t.on));

// 7. Kartverket tiles failing → OpenStreetMap instead of a blank map, reported
t = await load({ tomtomMapKey: null }, 'light');
const swapped = await p.evaluate(() => {
  const kv = (window.__tiles || []).filter(x => x.on && x.url.includes('kartverket')).pop();
  kv.layer.fire('tileload');
  const before = (window.__tiles || []).filter(x => x.on).map(x => x.url);
  return { before };
});
console.log('one good tile → stays on Kartverket:', swapped.before.some(u => u.includes('kartverket')) ? 'OK' : 'FAIL');
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.removeItem('fn_errors'));
t = await load({ tomtomMapKey: null }, 'light');
const fell = await p.evaluate(() => {
  const kv = (window.__tiles || []).filter(x => x.on && x.url.includes('kartverket')).pop();
  for (let i = 0; i < 3; i++) kv.layer.fire('tileerror');
  return { on: (window.__tiles || []).filter(x => x.on).map(x => x.url), log: localStorage.getItem('fn_errors') || '' };
});
console.log('Kartverket down → OSM:', fell.on.length === 1 && fell.on[0].includes('tile.openstreetmap.org') ? 'OK' : 'FAIL ' + JSON.stringify(fell.on));
console.log('failure reported:', fell.log.includes('Kartverket') ? 'OK' : 'FAIL');

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
