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
await when(p, 'Avreise', { time: '12:08' });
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

// iPad either way up: list and map side by side, edge to edge.
// A phone turned sideways keeps one full-width column.
async function layout(width, height) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  const pg = await c.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('input[type=text]');
  const r = await pg.evaluate(() => {
    const win = document.querySelector('#root > div > div');
    const panes = [...win.firstElementChild.children].map(e => Math.round(e.getBoundingClientRect().width));
    const b = win.getBoundingClientRect();
    return { w: Math.round(b.width), h: Math.round(b.height), panes, scrollX: document.documentElement.scrollWidth > innerWidth };
  });
  if (width === 820) await pg.screenshot({ path: SHOT + '/24-ipad.png' });
  await c.close();
  return r;
}
for (const [name, w, hgt] of [['iPad portrait', 820, 1180], ['iPad landscape', 1180, 820], ['iPad mini portrait', 744, 1133]]) {
  const r = await layout(w, hgt);
  const two = r.w === w && r.h === hgt && r.panes.length >= 2 && r.panes[0] >= 360 && r.panes[0] <= 440 && r.panes[1] >= 300 && !r.scrollX;
  console.log(name + ':', JSON.stringify(r), two ? 'OK list + map' : 'FAIL');
}
const ph = await layout(844, 390);
console.log('phone sideways:', JSON.stringify(ph), ph.w === 844 && !ph.scrollX && ph.panes.length >= 1 ? 'OK one full-width column' : 'FAIL');
await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
