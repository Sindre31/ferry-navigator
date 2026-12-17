import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
await when(p, 'Avreise', { time: '12:00' }); // depart exactly at 12:00
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);

// the map shows each route's travel time (see drive26), not the clock
// times of the selected trip's stops — the sheet holds those
const clockBadges = await p.evaluate(() => (window.__badges || []).filter(h => h.includes('border-radius:20px')).length);
console.log('no clock-time badges on the map:', clockBadges === 0 ? 'OK' : 'FAIL ' + clockBadges);
const arrival = () => p.evaluate(() => [...document.querySelectorAll('span,div')].map(e => e.textContent).find(t => /^ankomst \d\d:\d\d/.test(t)));
const before = await arrival();
// pick a later ferry departure (2nd chip)
await p.$$eval('div', els => { const c = els.filter(e => e.hasAttribute('data-dep')); c[1].click(); });
await p.waitForTimeout(500);
const after = await arrival();
console.log('arrival before:', before, '| after:', after);
console.log('sheet updates on ferry change:', before && after && before !== after ? 'OK' : 'FAIL');
await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
