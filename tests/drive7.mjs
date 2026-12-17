// No price in the app: the trip's footer holds only "Del" and "Start
// navigasjon", each ferry leg links to its "Rutetider"; no fare, no vehicle picker.

import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search } from './ui.mjs';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');

const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);
await p.waitForFunction(() => !!document.querySelector('[data-leave]'), null, { timeout: 15000 });

const price = await p.evaluate(() => /\d\s*kr\b|Fergetakst/.test(document.body.innerText));
console.log('no price on the trip:', !price ? 'OK' : 'FAIL');
const picker = await p.locator('text=⚡ El-bil').count() + await p.locator('text=🚐 Over 6 m').count();
console.log('no vehicle picker:', picker === 0 ? 'OK' : 'FAIL ' + picker);
const buttons = await p.locator('div:text-is("Del")').count() + await p.locator('[data-start]').count();
const tt = await p.locator('[data-tt]').count(), legs = await p.locator('[data-deps]').count();
console.log('footer: Del + Start:', buttons === 2 ? 'OK' : 'FAIL ' + buttons, '| Rutetider on each ferry leg:', tt >= legs ? 'OK ' + tt : 'FAIL ' + tt);
await p.screenshot({ path: SHOT + '/16-footer.png' });

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
