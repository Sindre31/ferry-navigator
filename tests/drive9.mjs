import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
await buffer(p);
const m5 = await p.locator('div:text-is("-5")').count();
console.log('-5 preset:', m5 === 1 ? 'OK' : 'FAIL');
await p.locator('div:text-is("-5")').click();
const active = await p.locator('div:text-is("-5")').evaluate(el => el.style.background);
console.log('-5 selectable:', active.includes('43')||active.includes('var(--acc)') ? 'OK highlighted' : 'FAIL ' + active);
// plan with -5 → buffer chip shows -5 min buffer
await when(p, 'Ankomst');
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);
await toSearch(p);
const chip = await p.locator('text=Buffer -5 min').count();
console.log('planned with -5 buffer:', chip >= 1 ? 'OK' : 'FAIL');

// a chosen buffer is kept with the saved plan
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-plan]');
console.log('chosen buffer kept on reload:', (await p.locator('text=Buffer -5 min').count()) >= 1 ? 'OK' : 'FAIL');
// a plan saved before the default went from 5 to 0 min moves to 0
await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('fn_plan')); delete o.bv; o.margin = 5; localStorage.setItem('fn_plan', JSON.stringify(o)); });
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-plan]');
await p.waitForTimeout(300);
const old5 = await p.locator('text=/Buffer \\d+ min/').count();
const sel0 = await buffer(p).then(() => p.locator('[data-buffer="0"]').evaluate(el => el.style.background));
console.log('old plan with 5 min → default 0:', old5 === 0 && sel0.includes('acc') ? 'OK' : 'FAIL ' + old5 + ' ' + sel0);
await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
