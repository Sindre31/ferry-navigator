import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('fn_gmaps_key', 'mock-key'); });
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
await when(p, 'Avreise', { time: '10:00' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
// open the coastal 2-ferry route (varying connections)
await openTrip(p, '2 ferger ·');

// the trip page is kept simple: no km/ferry/buffer chips, no best-times panel
const best = await p.locator('text=Beste avreisetider').count();
console.log('no best-times panel:', best === 0 ? 'OK' : 'FAIL');
const chips = await p.locator('text=/^\\d+ min buffer$/').count();
console.log('no chip row:', chips === 0 ? 'OK' : 'FAIL ' + chips);
const quay = await p.locator('text=/^På kaia \\d\\d:\\d\\d · \\d+ min overfart$/').count();
console.log('short ferry line:', quay >= 1 ? 'OK "På kaia hh:mm · n min overfart"' : 'FAIL');

// no full-screen or zoom buttons on the map
console.log('no map buttons:', (await p.locator('[data-mapfull]').count()) === 0 && (await p.locator('.leaflet-control-zoom').count()) === 0 ? 'OK' : 'FAIL');
await p.screenshot({ path: SHOT + '/25-trip.png' });

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
