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

// map in full screen and back
await p.locator('[data-mapfull=open]').first().click();
await p.waitForSelector('[data-fullmap]', { timeout: 5000 });
const box = await p.locator('[data-fullmap]').boundingBox();
console.log('full-screen map:', box && box.width === 390 && box.height === 900 ? 'OK covers the screen' : 'FAIL ' + JSON.stringify(box));
const start = await p.locator('[data-fullmap] >> text=Start').count();
console.log('start from the full map:', start === 1 ? 'OK' : 'FAIL');
await p.locator('[data-mapfull=close]').click();
await p.waitForTimeout(200);
console.log('close full map:', (await p.locator('[data-fullmap]').count()) === 0 && (await p.locator('[data-back]').count()) === 1 ? 'OK back on the trip' : 'FAIL');
await p.screenshot({ path: SHOT + '/25-trip.png' });

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
