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
  permissions: ['clipboard-write', 'clipboard-read'],
});
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('pageerror: ' + e.message));
await p.evaluate(() => localStorage.clear()).catch(() => {});
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]', { timeout: 10000 });

// 1. Depart-at mode: click "Kl." → time field + Nå shortcut appear
await when(p, 'Avreise');
const timeFields = await p.locator('input[type=time]').count();
const nowBtn = await p.locator('div:text-is("Nå")').count();
console.log('depart-at mode:', timeFields === 1 && nowBtn === 2 ? 'OK time field + Nå button' : 'FAIL');
await p.locator('div:text-is("Ankomst")').click(); // back to arrive mode for the rest

// 2. Norwegian only: no language or theme switch anywhere
const toggles = await p.locator('div:text-is("EN"), div:text-is("NO"), div:text-is("🌙")').count();
console.log('no language/theme switch:', toggles === 0 ? 'OK' : 'FAIL ' + toggles);

// 3. Plan a route (Norwegian)
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);

// 4. Departure picker chips on the ferry leg
const chips = await p.$$eval('div', els => els.filter(e => e.hasAttribute('data-dep')).map(e => e.textContent));
console.log('dep chips:', chips.length > 1 ? 'OK ' + chips.join(' ') : 'FAIL');
const leaveBefore = await p.locator('[data-leave]').first().textContent();
await p.$$eval('div', els => { const c = els.filter(e => e.hasAttribute('data-dep')); c[1].click(); });
await p.waitForTimeout(400);
const leaveAfter = await p.locator('[data-leave]').first().textContent();
console.log('pick another departure:', leaveAfter !== leaveBefore ? `OK leaveBy ${leaveBefore} → ${leaveAfter}` : 'FAIL unchanged');
await p.screenshot({ path: SHOT + '/14-pick-departure.png' });

// 5. Only the trip: no tab bar, no separate departures screen. The ferry's
// departures are one tap away on its leg ("Rutetider")
const tabs = await p.locator('div:text-is("Avganger"), div:text-is("Neste ferge")').count();
console.log('no departures tab:', tabs === 0 ? 'OK' : 'FAIL ' + tabs);
await p.locator('[data-tt="0"]').click();
await p.waitForSelector('[data-timetable]', { timeout: 5000 });
const ttName = await p.locator('[data-timetable] >> text=Lavik – Oppedal').count();
const rows = await p.locator('span:text-is("INNSTILT")').count();
const alertBox = await p.locator('text=Redusert kapasitet').count();
console.log('ferry leg → departures:', ttName >= 1 ? 'OK Lavik – Oppedal' : 'FAIL', '| cancelled row', rows >= 1 ? 'OK' : 'FAIL', '| alert', alertBox >= 1 ? 'OK' : 'FAIL');
await p.screenshot({ path: SHOT + '/15-ferry-departures.png' });

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
