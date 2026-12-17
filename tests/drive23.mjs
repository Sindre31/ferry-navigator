// TomTom routing via /api/route: used first, gets the trip's time, falls back
// to Google/OSRM when the deployment has no key or TomTom fails.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch();
const errors = [];
const BASE = 'http://127.0.0.1:8741/index.html';

const oslo = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(d);
const tomorrow = oslo(new Date(Date.now() + 864e5));
const link = (mode, date, tid) => BASE + '?' + new URLSearchParams({
  fra: 'Bergen', fra_p: '60.39000,5.32000', til: 'Ålesund', til_p: '62.47000,6.15000',
  dato: date, modus: mode, tid: String(tid), buffer: '5' });

// TomTom answers (already in the app's shape, as /api/route returns them):
// the first drive is 100 min with traffic, where OSRM says 90
function ttAnswer() {
  return url => {
    const ferry = !url.includes('avoid=ferries');
    const route = ferry ? {
      duration: 15000, distance: 230000, source: 'tomtom', trafficDelay: 600,
      geometry: { coordinates: [[5.32, 60.39], [5.53, 61.11], [5.60, 61.15], [6.15, 62.47]] },
      legs: [{ summary: 'E39', steps: [
        { mode: 'driving', duration: 6000, distance: 90000, geometry: { coordinates: [[5.32, 60.39], [5.53, 61.11]] } },
        { mode: 'ferry', duration: 1200, distance: 5000, geometry: { coordinates: [[5.53, 61.11], [5.60, 61.15]] } },
        { mode: 'driving', duration: 7800, distance: 135000, geometry: { coordinates: [[5.60, 61.15], [6.15, 62.47]] } }] }],
    } : {
      duration: 17400, distance: 310000, source: 'tomtom',
      geometry: { coordinates: [[5.32, 60.39], [6.40, 61.20], [6.15, 62.47]] },
      legs: [{ summary: 'E16, Rv5', steps: [
        { mode: 'driving', duration: 17400, distance: 310000, geometry: { coordinates: [[5.32, 60.39], [6.40, 61.20], [6.15, 62.47]] } }] }],
    };
    return { status: 200, body: { code: 'Ok', routes: [route] } };
  };
}

async function open(url, handlerSrc) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
  if (handlerSrc) await ctx.addInitScript(`window.__tomtom=${handlerSrc};`);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => [...document.querySelectorAll('div')].some(e => e.style.fontSize === '46px'), null, { timeout: 15000 });
  return { ctx, p };
}
const firstDrive = p => p.evaluate(() => JSON.parse(localStorage.getItem('fn_plan')).results[0].drives[0].dur);
const calls = p => p.evaluate(() => window.__ttCalls || []);
const handler = `(${ttAnswer.toString()})()`;

// 1. leave at a set time tomorrow: TomTom is asked for exactly that time
let { ctx, p } = await open(link('leave', tomorrow, 480), handler);
let c = await calls(p);
console.log('TomTom used first:', c.length >= 2 ? 'OK ' + c.length + ' calls' : 'FAIL ' + c.length);
console.log('departAt = trip time:', c.every(u => u.includes('departAt=' + tomorrow + 'T08%3A00')) ? 'OK' : 'FAIL ' + c[0]);
console.log('ferry-free probe sent:', c.some(u => u.includes('avoid=ferries')) ? 'OK' : 'FAIL');
let d = await firstDrive(p);
console.log('plan uses TomTom drive time:', d === 100 ? 'OK 100 min' : 'FAIL ' + d);
const noOsrm = await p.evaluate(() => performance.getEntriesByType('resource').every(e => !e.name.includes('router.project-osrm.org')));
console.log('no OSRM request:', noOsrm ? 'OK' : 'FAIL');
await ctx.close();

// 2. arrive-by: TomTom gets the arrival time
({ ctx, p } = await open(link('arrive', tomorrow, 720), handler));
c = await calls(p);
console.log('arriveAt = arrival time:', c.length && c.every(u => u.includes('arriveAt=' + tomorrow + 'T12%3A00') && !u.includes('departAt')) ? 'OK' : 'FAIL ' + c[0]);
await ctx.close();

// 3. now: TomTom uses live traffic
({ ctx, p } = await open(link('now', oslo(new Date()), 0), handler));
c = await calls(p);
console.log('now → departAt=now:', c.length && c.every(u => u.includes('departAt=now')) ? 'OK' : 'FAIL ' + c[0]);
await ctx.close();

// 4. a deployment without TOMTOM_KEY: falls back, and stops asking
({ ctx, p } = await open(link('leave', tomorrow, 480), null));
d = await firstDrive(p);
const before = (await calls(p)).length;
console.log('no key → OSRM fallback:', d === 90 ? 'OK 90 min' : 'FAIL ' + d);
await p.locator('div:text-is("Plan")').click();
await p.waitForSelector('text=Finn rute');
await p.locator('text=Finn rute').click();
await p.waitForFunction(() => [...document.querySelectorAll('div')].some(e => e.style.fontSize === '46px'), null, { timeout: 15000 });
await p.waitForTimeout(200);
const after = (await calls(p)).length;
console.log('asks only once per session:', after === before ? 'OK' : `FAIL ${before} → ${after}`);
await ctx.close();

// 5. TomTom fails upstream: the trip still plans
({ ctx, p } = await open(link('leave', tomorrow, 480), `()=>({status:502,body:{code:'Upstream'}})`));
d = await firstDrive(p);
console.log('TomTom error → fallback:', d === 90 ? 'OK' : 'FAIL ' + d);
await ctx.close();

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
