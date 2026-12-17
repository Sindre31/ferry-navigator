// The alternative routes on the map, each with its travel time: a label per
// route (duration + ferries), the chosen one dark; tapping another route's
// label switches to that trip.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { trips, openTrip } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('fn_gmaps_key', 'mock-key'); });
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await trips(p);
const durs = await p.$$eval('[data-trip] [data-dur]', els => els.map(e => e.textContent));
console.log('trips:', durs.length >= 2 ? 'OK ' + durs.join(', ') : 'FAIL need alternatives ' + durs.length);

// labels drawn by the newest map: one per route, the opened trip selected
const labels = () => p.evaluate(() => {
  const ms = (window.__markers || []).filter(m => m.icon && /data-maplabel/.test(m.icon.html));
  const last = ms.slice(-[...new Set(ms.map(m => m.icon.html.match(/data-alt="(\d+)"/)[1]))].length);
  return last.map(m => ({ alt: +m.icon.html.match(/data-alt="(\d+)"/)[1], sel: /data-sel/.test(m.icon.html),
    text: m.icon.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }));
});
await p.evaluate(() => { window.__markers = []; });
await openTrip(p, 0, { details: false });
let ls = await labels();
console.log('a label per route:', ls.length === durs.length ? 'OK ' + ls.map(l => l.text + (l.sel ? ' *' : '')).join(' | ') : 'FAIL ' + JSON.stringify(ls));
console.log('labels show the times:', durs.every((d, i) => ls.find(l => l.alt === i)?.text.startsWith(d)) ? 'OK' : 'FAIL');
console.log('ferries in labels:', ls.some(l => /ferge|ferger/.test(l.text)) && ls.some(l => /Uten ferge/.test(l.text)) ? 'OK' : 'FAIL');
console.log('opened trip selected:', ls.filter(l => l.sel).map(l => l.alt).join() === '0' ? 'OK' : 'FAIL');

// tap another route's label → that trip in the sheet, its label selected
const arrive0 = await p.locator('[data-arrive]').textContent();
await p.evaluate(() => {
  const m = (window.__markers || []).filter(m => m.icon && /data-alt="1"/.test(m.icon.html)).pop();
  m.fire('click');
});
await p.waitForTimeout(400);
const arrive1 = await p.locator('[data-arrive]').textContent();
ls = await labels();
console.log('tap a label switches trip:', arrive1 !== arrive0 && ls.find(l => l.sel)?.alt === 1 ? 'OK ' + arrive0 + ' → ' + arrive1 : 'FAIL ' + arrive0 + ' / ' + arrive1 + ' ' + JSON.stringify(ls));
console.log('still on the map:', (await p.locator('[data-detail]').getAttribute('data-open')) === '0' ? 'OK' : 'FAIL');

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
