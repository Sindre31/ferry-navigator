// Ferry times only ever come from Entur: with no timetable there are no
// made-up departures, and the trip says the times are missing. The query's
// window starts at Oslo midnight in both winter (+01:00) and summer (+02:00).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { trips, openTrip, when } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');

// 1. time zone: Oslo midnight as UTC, winter and summer, and on the DST days
const tz = await p.evaluate(() => ({
  winter: osloMidnight('2026-12-18'), summer: osloMidnight('2026-07-01'),
  springDst: osloMidnight('2026-03-29'), autumnDst: osloMidnight('2026-10-25'),
}));
const tzOk = tz.winter === '2026-12-17T23:00:00.000Z' && tz.summer === '2026-06-30T22:00:00.000Z'
  && tz.springDst === '2026-03-28T23:00:00.000Z' && tz.autumnDst === '2026-10-24T22:00:00.000Z';
console.log('Oslo midnight, winter/summer/DST days:', tzOk ? 'OK' : 'FAIL ' + JSON.stringify(tz));

// 2. no timetable from Entur → no made-up departures, the trip says so
await p.evaluate(() => { window.__noDeps = true; window.__jpBodies = []; });
await when(p, 'Avreise', { time: '10:00' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await trips(p);
const body = await p.evaluate(() => (window.__jpBodies || []).find(b => b.includes('estimatedCalls')) || '');
const start = (/startTime:\\?"([^"\\]+)/.exec(body) || [])[1];
const today = await p.evaluate(() => todayOslo());
console.log('query starts at Oslo midnight:', start && start === (await p.evaluate(d => osloMidnight(d), today)) && !body.includes('+02:00') ? 'OK ' + start : 'FAIL ' + start);
const cardWarn = await p.locator('[data-trip] [data-notimes-warn]').count();
const unknownBadge = await p.locator('[data-trip] [data-notimes]').count();
const ferryCards = await p.locator('[data-trip]').filter({ hasText: /\d fer(ge|ger) ·/ }).count();
console.log('trip cards say times are missing:', ferryCards >= 1 && cardWarn === ferryCards && unknownBadge >= ferryCards ? 'OK ' + cardWarn + ' cards' : `FAIL warn=${cardWarn} badges=${unknownBadge} ferryCards=${ferryCards}`);
console.log('the no-ferry option is not pushed out by optimistic ferry routes:', (await p.locator('[data-trip]').filter({ hasText: 'Uten ferge ·' }).count()) === 1 ? 'OK' : 'FAIL');
console.log('no made-up :00/:30 grid on the cards:', (await p.locator('[data-trip]').filter({ hasText: /Oppedal \d\d:(00|30)/ }).count()) === 0 ? 'OK' : 'FAIL');

await openTrip(p, '1 ferge ·');
const legWarn = await p.locator('[data-legs] [data-notimes-warn]').count();
const chips = await p.locator('[data-dep]').count();
const tt = await p.locator('[data-tt]').count();
const demo = await p.locator('text=DEMO').count();
console.log('ferry leg: warning, no departure choices, no timetable link, no DEMO tag:',
  legWarn === 1 && chips === 0 && tt === 0 && demo === 0 ? 'OK' : `FAIL warn=${legWarn} chips=${chips} tt=${tt} demo=${demo}`);
// the ferry is counted as leaving when you reach the quay: no wait
const quay = await p.locator('text=/På kaia \\d\\d:\\d\\d/').first().textContent();
const ferryTime = await p.$$eval('[data-steptime]', els => els.map(e => e.textContent))
console.log('leaves when you arrive:', quay.includes(ferryTime[1]) ? 'OK ' + quay + ' → ' + ferryTime[1] : 'FAIL ' + quay + ' / ' + ferryTime.join(','));

// 3. Entur answers again → live times come back on the next refresh
await p.evaluate(() => { window.__noDeps = false; document.dispatchEvent(new Event('visibilitychange')); });
await p.waitForFunction(() => !document.querySelector('[data-legs] [data-notimes-warn]'), null, { timeout: 8000 }).catch(() => {});
const after = await p.locator('[data-legs] [data-notimes-warn]').count();
console.log('live times replace the warning:', after === 0 && (await p.locator('[data-dep]').count()) > 0 ? 'OK' : 'FAIL ' + after);

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
