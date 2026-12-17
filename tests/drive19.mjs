import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 780 },
  geolocation: { latitude: 60.39, longitude: 5.32 },
  permissions: ['geolocation'],
});
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
await when(p, 'Ankomst', { time: '17:30' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);

// 1. live vessel marker on results map (mock returns one WATER vehicle)
await p.waitForTimeout(600);
const vessel = await p.evaluate(() => (window.__badges || []).filter(h => h.includes('data-vessel')).length);
console.log('live vessel on results map:', vessel >= 1 ? 'OK drawn' : 'FAIL');
// only the boat on this crossing: no duplicate, no boat elsewhere in the box, no stale report
const perDraw = await p.evaluate(() => { const b = window.__badges || []; let last = 0; b.forEach((h, i) => { if (h.includes('data-vessel')) last = i; });
  let n = 0; for (let i = last; i >= 0 && b[i].includes('data-vessel'); i--) n++; return n; });
console.log('only boats on the route:', perDraw === 1 ? 'OK 1' : 'FAIL ' + perDraw);

// 2. offline persistence: reload → plan restored without replanning
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-plan]', { timeout: 10000 });
const restored = await p.locator('[data-trip]').count();
const state = await p.locator('[data-trips]').getAttribute('data-state');
console.log('plan restored after reload:', restored >= 1 && state === 'ok' ? 'OK trips listed without a new search' : 'FAIL ' + restored + ' ' + state);
await openTrip(p, 0);
console.log('restored results screen: OK');

// 3. reroute in navigation: go far off route twice
await p.locator('[data-start]').click();
await p.waitForSelector('text=til fergekaia', { timeout: 10000 });
await ctx.setGeolocation({ latitude: 60.90, longitude: 7.00 });
await p.waitForTimeout(1300);
await ctx.setGeolocation({ latitude: 60.91, longitude: 7.01 });
await p.waitForTimeout(2500);
const body = await p.locator('body').innerText();
const rerouted = !errors.length && (body.includes('til mål') || body.includes('til fergekaia'));
console.log('reroute survived:', rerouted ? 'OK nav still live after off-route replan' : 'FAIL');
const stillNav = await p.locator('div:text-is("✕")').count();
console.log('still in nav mode:', stillNav === 1 ? 'OK' : 'FAIL');

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
