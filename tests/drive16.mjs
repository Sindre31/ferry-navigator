import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { search, trips, openTrip, toSearch, when, openWhen, buffer } from './ui.mjs';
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

// depart-at 12:08 → you leave exactly at 12:08, the wait lands at the quay
await when(p, 'Kl.', { time: '12:08' });
const inputs = p.locator('input[type=text]');
await inputs.nth(0).fill('Bergen');
await p.locator('text=Bergen, Vestland').first().click();
await inputs.nth(1).fill('Ålesund');
await p.locator('text=Ålesund, Møre og Romsdal').first().click();
await search(p);
const getLeave = () => p.$$eval('div', els => els.find(e => e.style.fontSize === '46px').textContent);
const leave = await getLeave();
console.log('depart-at leaves exactly:', leave, leave === '12:08' ? 'OK exactly 12:08' : 'FAIL moved off 12:08');

// tab bar visible on the trip, and a way back to the suggestions
const planTab = await p.locator('div:text-is("Reise")').count();
const backBtn = await p.locator('[data-back]').count();
console.log('trip: tab bar', planTab >= 1 ? 'OK visible' : 'FAIL', '| back to suggestions', backBtn === 1 ? 'OK' : 'FAIL');

// tight: pick an earlier ferry #1 chip reachable from requested time with <buffer slack
await p.$$eval('div', els => { const c = els.filter(e => e.children.length === 0 && /^\d\d:\d\d( \+1)?$/.test(e.textContent) && e.style.cursor === 'pointer' && e.style.fontSize === '12px'); c[1].click(); });
await p.waitForTimeout(400);
const tight = await p.locator('text=Dårlig tid').count();
const lateW = await p.locator('text=etter denne avgangen').count();
console.log('tight/late marking after earlier pick:', tight >= 1 ? 'OK tight shown' : (lateW >= 1 ? 'OK late warning shown' : 'FAIL neither'));
await p.screenshot({ path: SHOT + '/23-tight.png' });
await ctx.close();

// iPad layout
const ctx2 = await browser.newContext({ viewport: { width: 820, height: 1180 } });
const p2 = await ctx2.newPage();
await p2.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
await p2.waitForSelector('input[type=text]');
const dims = await p2.evaluate(() => {
  const el = document.querySelector('#root > div > div');
  const r = el.getBoundingClientRect();
  return { w: r.width, h: r.height };
});
console.log('iPad layout:', JSON.stringify(dims), dims.w === 560 && dims.h === 1180 ? 'OK full-height 560px column' : 'FAIL');
await p2.screenshot({ path: SHOT + '/24-ipad.png' });
await ctx2.close(); await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
