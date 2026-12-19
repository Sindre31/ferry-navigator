import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';

const BASE = 'http://127.0.0.1:8741/index.html';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({
  viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true,
  geolocation: { latitude: 60.39, longitude: 5.32 },
  permissions: ['geolocation', 'clipboard-write', 'clipboard-read'],
});
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('pageerror: ' + e.message));
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]', { timeout: 10000 });

// 1. Fra is "Min posisjon": pick only a destination and the trip starts where you are
const ph = await p.locator('input[type=text]').first().getAttribute('placeholder');
console.log('Fra defaults to my position:', ph === 'Min posisjon' ? 'OK' : 'FAIL ' + ph);
await p.locator('input[type=text]').nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await p.waitForFunction(() => document.querySelector('input[type=text]').value === 'Testveien 1, Bergen', null, { timeout: 8000 });
console.log('my location filled in by itself: OK "Testveien 1, Bergen"');
// no location button next to Fra; emptying Fra leaves it empty, "Min posisjon" under it brings you back
console.log('no location button:', (await p.locator('div:text-is("⌖")').count()) === 0 ? 'OK' : 'FAIL');
const fra = p.locator('input[type=text]').first();
await fra.fill('Ber');
await fra.fill('');
await p.waitForTimeout(1200);
const stayed = await fra.inputValue();
console.log('emptied Fra stays empty:', stayed === '' ? 'OK' : 'FAIL ' + stayed);
await p.locator('[data-myloc]').click();
await p.waitForFunction(() => document.querySelector('input[type=text]').value === 'Testveien 1, Bergen', null, { timeout: 8000 });
console.log('"Min posisjon" under Fra → my position again: OK');
await search(p);
console.log('trip from my position planned: OK');

// 2. no via button on the search screen (a shared link can still carry one, see the end)
console.log('no via button:', (await p.locator('text=+ Legg til via-punkt').count()) === 0 ? 'OK' : 'FAIL');

// 3. no price shown (left out to keep the screen simple)
const fare = await p.locator('text=/\\d+ kr/').count() + await p.locator('text=Fergetakst · estimat').count();
console.log('no price:', fare === 0 ? 'OK' : 'FAIL ' + fare);

// 4. Alert shown on ferry step
const alert = await p.locator('text=Redusert kapasitet').count();
console.log('disruption alert:', alert >= 1 ? 'OK shown' : 'FAIL');
await p.screenshot({ path: SHOT + '/10-results-alert.png' });

// 5. Share URL carries the trip
await p.locator('text=Del').click();
await p.waitForSelector('text=✓ Kopiert', { timeout: 5000 });
const clip = await p.evaluate(() => navigator.clipboard.readText());
console.log('share url:', clip.includes('fra_p=') && clip.includes('til_p=') && !clip.includes('via=') ? 'OK' : 'FAIL', '|', decodeURIComponent(clip.split('?')[1].slice(0, 80)) + '…');

// 6. Timetable: cancelled + alert box
await p.locator('text=Rutetider').first().click();
await p.waitForSelector('text=Kryssing', { timeout: 5000 });
const cancelled = await p.locator('text=INNSTILT').count();
const ttAlert = await p.locator('text=Redusert kapasitet').count();
console.log('timetable: cancelled', cancelled >= 1 ? 'OK' : 'FAIL', '| alert box', ttAlert >= 1 ? 'OK' : 'FAIL');
await p.screenshot({ path: SHOT + '/11-timetable-cancelled.png' });

// 7. Recents: back to plan, row should exist (from/to only); toggle favorite
await p.locator('div:text-is("‹")').first().click(); // timetable → results
await p.waitForFunction(() => !!document.querySelector('[data-leave]'), null, { timeout: 5000 });
await toSearch(p); // back to the search screen
// the trip list shows while from/to are filled; clear "to" to see recents
await p.locator('input[type=text]').nth(1).fill('');
const recentRow = await p.locator('text=Testveien 1 → Ålesund').count();
const recentVia = await p.locator('text=via Førde').count();
console.log('recents row:', recentRow >= 1 && recentVia === 0 ? 'OK from/to only' : `FAIL (row=${recentRow}, via=${recentVia})`);
await p.locator('div:text-is("☆")').first().click();
const starred = await p.locator('div:text-is("★")').count();
console.log('favorite toggle:', starred >= 1 ? 'OK' : 'FAIL');
await p.screenshot({ path: SHOT + '/12-recents.png' });

// 8. Persist across reload + tap recent = auto plan
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-plan]', { timeout: 10000 });
await p.locator('input[type=text]').nth(1).fill('');
const persisted = await p.locator('div:text-is("★")').count();
console.log('recents persist reload:', persisted >= 1 ? 'OK still favorite' : 'FAIL');
// tapping a recent fills the fields and the trips follow, as for any from/to
await p.locator('text=Testveien 1 → Ålesund').first().click();
await p.waitForTimeout(300);
const filled = await p.$$eval('input[type=text]', els => els.slice(0, 2).map(e => e.value));
console.log('tap recent fills fields:', filled[0].startsWith('Testveien 1') && filled[1].startsWith('Ålesund') ? 'OK ' + filled.join(' → ') : 'FAIL ' + filled.join(' / '));
await search(p);
console.log('recent → trips → trip: OK');

// 9. a shared link with a via point still plans through it and shares it on
await p.goto(BASE + '?' + new URLSearchParams({ fra: 'Bergen, Vestland', fra_p: '60.39,5.32', via: 'Førde, Sunnfjord', via_p: '61.45,5.85', til: 'Ålesund, Møre og Romsdal', til_p: '62.47,6.15' }), { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-back]', { timeout: 15000 });
await p.screenshot({ path: SHOT + '/9-plan-via.png' });
await p.locator('text=Del').click();
await p.waitForSelector('text=✓ Kopiert', { timeout: 5000 });
const clip2 = await p.evaluate(() => navigator.clipboard.readText());
console.log('via from a shared link:', clip2.includes('via=') && clip2.includes('via_p=') ? 'OK' : 'FAIL');

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
