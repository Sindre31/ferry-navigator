import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
const SHOT = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
mkdirSync(SHOT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'dark' });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');

// light by default, even when the OS asks for dark
const bg1 = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const txt = await p.evaluate(() => getComputedStyle([...document.querySelectorAll('div')].find(e => e.textContent === 'Hvor skal du?')).color);
// the search sits in a dark header with white text; the page itself is light
const hdr = await p.evaluate(() => getComputedStyle(document.querySelector('[data-header]')).backgroundColor);
console.log('default light bg:', bg1, '| heading', txt, 'on', hdr, bg1 === 'rgb(233, 237, 242)' && txt === 'rgb(255, 255, 255)' && hdr === 'rgb(20, 33, 61)' ? 'OK' : 'FAIL');

// no theme switch, and an old dark choice left on the device is ignored
console.log('no theme switch:', (await p.locator('[title="Tema"]').count()) === 0 ? 'OK' : 'FAIL');
await p.evaluate(() => localStorage.setItem('fn_theme', 'dark'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=text]');
const bg2 = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
console.log('old dark setting ignored:', bg2 === 'rgb(233, 237, 242)' ? 'OK' : 'FAIL ' + bg2);
await p.screenshot({ path: SHOT + '/26-light-plan.png' });

// plan a route in light mode
await when(p, 'Ankomst', { time: '17:30' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);
await p.screenshot({ path: SHOT + '/27-light-results.png' });
console.log('light results screen: OK rendered');

await ctx.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
