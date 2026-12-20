// A trip opens on the map: the route over the whole screen, a short sheet
// at the bottom (times, legs, Start). "Se detaljer" pulls up every leg; the
// sheet stays up across the timetable, and a new trip opens on the map again.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { trips, openTrip, openDetails, toSearch, when } from './ui.mjs';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
await trips(p);
console.log('no tab bar:', (await p.locator('div:text-is("Avganger")').count()) === 0 ? 'OK' : 'FAIL');

// 1. map first: the map fills the screen, the sheet shows only the summary
await openTrip(p, '2 ferger ·', { details: false });
const open0 = await p.locator('[data-detail]').getAttribute('data-open');
const legs0 = await p.locator('[data-legs]').count();
const noMapBtns = (await p.locator('[data-mapfull]').count()) === 0;
const sheet = await p.locator('[data-sheet]').boundingBox();
console.log('map first:', open0 === '0' && legs0 === 0 ? 'OK legs hidden' : 'FAIL ' + open0 + '/' + legs0,
  '| sheet', sheet && sheet.height < 844 * 0.6 && sheet.y + sheet.height >= 843 ? 'OK at the bottom, ' + Math.round(sheet.height) + 'px' : 'FAIL ' + JSON.stringify(sheet),
  '| no full-screen button', noMapBtns ? 'OK' : 'FAIL');
const badges = await p.locator('[data-sheet] >> text=Lavik – Oppedal').count();
const start = await p.locator('[data-start]').isVisible();
console.log('summary: leave', (await p.locator('[data-leave]').textContent()), '| ferry badge', badges >= 1 ? 'OK' : 'FAIL', '| Start', start ? 'OK visible' : 'FAIL');
await p.screenshot({ path: SHOT + '/40-trip-map.png' });

// 2. details: every leg, the sheet almost to the top
await openDetails(p);
const sheet2 = await p.locator('[data-sheet]').boundingBox();
const deps = await p.locator('[data-deps]').count();
console.log('details:', deps === 2 && sheet2.y < 120 ? 'OK two ferry legs, sheet up' : 'FAIL ' + deps + ' ' + sheet2.y);
await p.screenshot({ path: SHOT + '/41-trip-details.png' });

// 3. timetable and back: the sheet is still up
await p.locator('[data-tt="1"]').click();
await p.waitForSelector('[data-timetable]');
await p.locator('[data-back]').click();
await p.waitForSelector('[data-detail]');
console.log('back from timetable keeps details:', (await p.locator('[data-detail]').getAttribute('data-open')) === '1' ? 'OK' : 'FAIL');

// 4. hide again, then a new trip opens on the map
await p.locator('[data-details]').click();
console.log('hide details:', (await p.locator('[data-legs]').count()) === 0 ? 'OK' : 'FAIL');
await openDetails(p);
await toSearch(p);
await openTrip(p, 'Uten ferge ·', { details: false });
console.log('new trip on the map:', (await p.locator('[data-detail]').getAttribute('data-open')) === '0' ? 'OK' : 'FAIL');

// 5. swipe up on the handle shows the legs
const swiped = await p.evaluate(() => {
  const el = document.querySelector('[data-sheettoggle]');
  const t = (y) => new Touch({ identifier: 1, target: el, clientX: 195, clientY: y });
  el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(700)], changedTouches: [t(700)] }));
  el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(560)] }));
  return true;
});
await p.waitForTimeout(150);
console.log('swipe up:', swiped && (await p.locator('[data-legs]').count()) === 1 ? 'OK legs shown' : 'FAIL');

// 6. a real drag: the sheet follows the finger, then snaps
const touch = (type, y) => p.evaluate(({ type, y }) => {
  const el = document.querySelector('[data-sheettoggle]');
  const t = new Touch({ identifier: 1, target: el, clientX: 195, clientY: y });
  el.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
}, { type, y });
await p.locator('[data-details]').click(); // close
const hClosed = (await p.locator('[data-sheet]').boundingBox()).height;
await touch('touchstart', 600); await touch('touchmove', 560); await touch('touchmove', 480);
const hMid = (await p.locator('[data-sheet]').boundingBox()).height;
await touch('touchend', 470); await p.waitForTimeout(400);
console.log('drag up:', hMid > hClosed + 80 ? 'OK follows finger' : 'FAIL ' + hClosed + '/' + hMid,
  '|', (await p.locator('[data-legs]').count()) === 1 ? 'OK snapped open' : 'FAIL');
await touch('touchstart', 100); await touch('touchmove', 200); await touch('touchmove', 400);
await touch('touchend', 410); await p.waitForTimeout(400);
console.log('drag down:', (await p.locator('[data-legs]').count()) === 0 ? 'OK snapped closed' : 'FAIL');

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
