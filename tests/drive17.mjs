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
await when(p, 'Kl.', { time: '10:00' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
// open the coastal 2-ferry route (varying connections)
await openTrip(p, '2 ferger ·');

// open best times
await p.locator('text=☀ Beste avreisetider').click();
await p.waitForSelector('text=korresponderer best', { timeout: 5000 });
const rows = await p.$$eval('span', els => {
  const best = els.filter(e => e.textContent === 'BEST').length;
  return best;
});
const totalRows = await p.$$eval('div', els => els.filter(e => e.style.justifyContent === 'space-between' && e.style.cursor === 'pointer' && /\d\d:\d\d/.test(e.textContent) && e.textContent.includes('→')).length);
console.log('best-times panel:', totalRows, 'rows,', rows, 'marked BEST', totalRows > 2 && rows >= 1 && rows < totalRows ? '→ OK varying totals' : '→ FAIL');
await p.screenshot({ path: SHOT + '/25-best-times.png' });

// click a BEST row → leaveBy jumps to that time
const getLeave = () => p.$$eval('div', els => els.find(e => e.style.fontSize === '46px').textContent);
const before = await getLeave();
const bestLeave = await p.$$eval('div', els => {
  const row = els.find(e => e.style.justifyContent === 'space-between' && e.style.cursor === 'pointer' && [...e.querySelectorAll('span')].some(s => s.textContent === 'BEST'));
  const t = row.querySelector('span').textContent;
  row.click();
  return t;
});
await p.waitForTimeout(400);
const after = await getLeave();
// depart-at mode never moves the departure earlier than the time you asked for,
// so an early best-row is clamped back to 10:00
const want = bestLeave < '10:00' ? '10:00' : bestLeave;
console.log('pick BEST row:', before, '→', after, after === want ? 'OK leaveBy = ' + want : `FAIL (expected ${want})`);

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
