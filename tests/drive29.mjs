// Navigation map: pan around freely; it returns to your position only after
// a few seconds without touching it. The ◎ button jumps back at once.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { search, when } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 780 },
  geolocation: { latitude: 60.39, longitude: 5.32 },
  permissions: ['geolocation'],
});
const p = await ctx.newPage();
// needs real Leaflet (vendor/leaflet.js) to pan: switch off mock.html's stub
await p.route('**/index.html', async r => {
  const res = await r.fetch();
  r.fulfill({ response: res, body: (await res.text()).replace('window.L={', 'window.__Lstub={') });
});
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
await p.locator('[data-start]').click();
await p.waitForSelector('text=til fergekaia', { timeout: 10000 });
await p.waitForTimeout(800);
// map centre in screen pixels of the user's position: ~0 when following
const off = () => p.evaluate(() => {
  const m = document.querySelector('.leaflet-container');
  const me = document.querySelector('[data-me]');
  const a = m.getBoundingClientRect(), b = me.getBoundingClientRect();
  return Math.round(Math.hypot(b.x + b.width / 2 - (a.x + a.width / 2), b.y + b.height / 2 - (a.y + a.height / 2)));
});
console.log('following at start:', (await off()) < 5 && (await p.locator('[data-follow]').getAttribute('data-follow')) === 'on' ? 'OK' : 'FAIL ' + await off());
// drag the map away
await p.mouse.move(200, 400); await p.mouse.down();
await p.mouse.move(120, 250, { steps: 8 }); await p.mouse.up();
await p.waitForTimeout(300);
const moved = await off();
// a position update while looking around must not snap back
await ctx.setGeolocation({ latitude: 60.40, longitude: 5.33 });
await p.waitForTimeout(1500);
const still = await off();
console.log('pan stays put:', moved > 100 && still > 100 ? 'OK ' + moved + 'px/' + still + 'px' : 'FAIL ' + moved + '/' + still,
  '| button off', (await p.locator('[data-follow]').getAttribute('data-follow')) === 'off' ? 'OK' : 'FAIL');
await p.waitForTimeout(4500);
console.log('back after idle:', (await off()) < 5 && (await p.locator('[data-follow]').getAttribute('data-follow')) === 'on' ? 'OK' : 'FAIL ' + await off());
// pan again, then ◎ brings it straight back
await p.mouse.move(200, 400); await p.mouse.down();
await p.mouse.move(300, 300, { steps: 8 }); await p.mouse.up();
await p.waitForTimeout(300);
await p.locator('[data-follow]').click();
await p.waitForTimeout(600);
console.log('◎ recentres:', (await off()) < 5 ? 'OK' : 'FAIL ' + await off());
// a finger drag (real touch events, as on a phone) pauses too, and a
// timetable refresh meanwhile (new trip object, same roads) keeps the view
await p.waitForTimeout(3000); // let the ◎ recentre settle past the idle window
const cdp = await ctx.newCDPSession(p);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
await touch('touchStart', 200, 400);
for (let k = 1; k <= 10; k++) { await touch('touchMove', 200 - k * 8, 400 - k * 15); await p.waitForTimeout(16); }
const held = await off();
await p.waitForTimeout(6000); // finger still down: no return while holding
const stillHeld = await off();
await touch('touchEnd');
await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await p.waitForTimeout(1500);
const afterRefresh = await off();
console.log('touch drag:', held > 100 && stillHeld > 100 ? 'OK held ' + stillHeld + 'px' : 'FAIL ' + held + '/' + stillHeld,
  '| refresh keeps view', afterRefresh > 100 ? 'OK' : 'FAIL ' + afterRefresh);
await p.waitForTimeout(5000);
console.log('back after lifting:', (await off()) < 5 ? 'OK' : 'FAIL ' + await off());
await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
