import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';

const BASE = 'http://127.0.0.1:8741/index.html';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('pageerror: ' + e.message));
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]', { timeout: 10000 });

// buffer presets 0/5/10 behind the buffer chip, default 0
await buffer(p);
for (const v of ['0','5','10']) {
  const c = await p.locator(`div:text-is("${v}")`).count();
  if (c < 1) console.log(`FAIL preset ${v} missing`);
}
// default 0 min: highlighted in the panel, not spelled out in the time pill
const defSel = await p.locator('[data-buffer="0"]').evaluate(el => el.style.background);
const pillQuiet = (await p.locator('text=/Buffer \\d+ min/').count()) === 0;
console.log('default buffer:', defSel.includes('acc') && pillQuiet ? 'OK 0 min' : 'FAIL ' + defSel);
// a 5 min buffer is no longer the default, so the time pill says so
await p.locator('[data-buffer="5"]').click();
console.log('non-default buffer in the pill:', (await p.locator('text=/Buffer 5 min/').count()) === 1 ? 'OK' : 'FAIL');
await p.locator('[data-buffer="0"]').click();

const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);
await p.waitForFunction(() => !!document.querySelector('[data-leave]'), null, { timeout: 10000 });

await p.locator('text=Rutetider').first().click();
await p.waitForSelector('text=Kryssing', { timeout: 5000 });
const rows = await p.locator('span:has-text("→")').count();
const tomorrow = await p.locator('text=I MORGEN').count();
console.log('timetable rows:', rows, '| next-day rows:', tomorrow, tomorrow > 0 ? 'OK 24h window crosses midnight' : 'FAIL no next-day departures');
await p.locator('.scroll-hide').first().evaluate(el => el.scrollTop = el.scrollHeight);
await p.screenshot({ path: SHOT + '/8-timetable-24h.png' });

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
