// Pick from and to on the map: tap a place → pin, address and "Reis herfra" /
// "Reis hit". On the phone from "Velg på kart" and on the trip map; side by
// side straight on the map to the right. Real Leaflet, as in drive29.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { trips, openTrip } from './ui.mjs';
const SHOTS = process.env.SHOT_DIR || '/tmp/ferrynav-shots';
const browser = await chromium.launch();
const errors = [];
const ok = (label, cond, extra = '') => console.log(label + ':', cond ? 'OK' : 'FAIL', extra);
const values = p => p.$$eval('input[type=text]', els => els.map(e => e.value));

async function page(viewport, { mobile = false, geo = false } = {}) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile,
    ...(geo ? { geolocation: { latitude: 60.39, longitude: 5.32 }, permissions: ['geolocation'] } : {}) });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/index.html', async r => {
    const res = await r.fetch();
    r.fulfill({ response: res, body: (await res.text()).replace('window.L={', 'window.__Lstub={') });
  });
  await p.goto('http://127.0.0.1:8741/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('input[type=text]');
  // a name per tapped point, so from and to can be told apart; __nameMs = slow
  // network, __noName = nothing nearby (sea, mountain)
  await p.evaluate(() => {
    const f = window.fetch;
    window.__osrm = [];
    window.fetch = function (url, o) {
      const u = String(url);
      if (u.includes('router.project-osrm.org')) window.__osrm.push(u);
      if (u.includes('geocoder/v1/reverse') && u.includes('layers=address') && window.__names) {
        const lat = +/point\.lat=([-\d.]+)/.exec(u)[1], lon = +/point\.lon=([-\d.]+)/.exec(u)[1];
        const features = window.__noName ? [] : [{ properties: { label: 'Vei ' + lat.toFixed(2) + ', Kommune' }, geometry: { coordinates: [lon, lat] } }];
        return new Promise(res => setTimeout(() => res(new Response(JSON.stringify({ features }), { status: 200 })), window.__nameMs || 0));
      }
      return f.apply(this, arguments);
    };
    window.__names = true;
  });
  return { ctx, p };
}
const name = p => p.locator('[data-pickname]').textContent();
const named = p => p.waitForFunction(() => /^(Vei|Punkt)/.test(document.querySelector('[data-pickname]')?.textContent || ''), null, { timeout: 6000 });
// distance between the pin's tip and where the finger was, in pixels
const pinOff = (p, x, y) => p.evaluate(([x, y]) => {
  const b = document.querySelector('[data-pin]').getBoundingClientRect();
  return Math.round(Math.hypot(b.x + b.width / 2 - x, b.bottom - 1 - y));
}, [x, y]);

// 1. phone: from, then to, in one go
{
  const { ctx, p } = await page({ width: 390, height: 780 }, { mobile: true });
  await p.locator('[data-pickmap]').tap();
  await p.waitForSelector('.leaflet-container');
  ok('hint', /velge fra eller til/.test(await p.locator('[data-pickhint]').textContent()));
  await p.touchscreen.tap(150, 300);
  await named(p);
  const off = await pinOff(p, 150, 300);
  ok('pin where you tapped', off <= 3, off + 'px');
  await p.screenshot({ path: SHOTS + '/pick-phone.png' });
  const fra = await name(p);
  await p.locator('[data-pickfrom]').tap();
  await p.waitForSelector('[data-pickcard]', { state: 'detached' });
  ok('map stays open for the destination', (await p.locator('[data-plan]').count()) === 0 && /trykk der du skal/.test(await p.locator('[data-pickhint]').textContent()),
    await p.locator('[data-pickhint]').textContent());
  // the view did not jump: the new start marker is where the pin was
  const at = await p.evaluate(() => { const b = document.querySelector('.leaflet-marker-icon').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  ok('view kept', Math.hypot(at[0] - 150, at[1] - 300) < 5, at.map(Math.round).join());
  await p.touchscreen.tap(230, 200);
  await named(p);
  const til = await name(p);
  await p.locator('[data-pickto]').tap();
  await p.waitForSelector('[data-plan]');
  await trips(p);
  const v = await values(p);
  ok('from and to filled in', v[0] === fra && v[1] === til && fra !== til, v.join(' → '));
  ok('trips found', (await p.locator('[data-trip]').count()) > 0);
  const n = await p.evaluate(() => window.__osrm.length);

  // new start with the destination already set: nothing searched on the map,
  // "Se reiser" finishes
  await p.locator('[data-pickmap]').tap();
  await p.waitForSelector('.leaflet-container');
  await p.waitForTimeout(400);
  await p.touchscreen.tap(120, 420);
  await named(p);
  const fra2 = await name(p);
  await p.locator('[data-pickfrom]').tap();
  await p.waitForSelector('[data-seetrips]');
  await p.waitForTimeout(700);
  ok('no search while still choosing', (await p.evaluate(() => window.__osrm.length)) === n);
  await p.locator('[data-seetrips]').tap();
  await trips(p);
  const v2 = await values(p);
  ok('"Se reiser" plans from the new start', v2[0] === fra2 && v2[1] === til && (await p.evaluate(() => window.__osrm.length)) > n, v2.join(' → '));

  // the trip map: card on top, and the sheet is still there
  await openTrip(p, 0, { details: false });
  await p.waitForTimeout(400);
  await p.touchscreen.tap(60, 330);
  await named(p);
  await p.screenshot({ path: SHOTS + '/pick-trip.png' });
  const [card, sheet] = await p.evaluate(() => ['[data-pickcard]', '[data-sheet]'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return { t: b.top, b: b.bottom }; }));
  ok('card clear of the sheet', card.b < sheet.t, Math.round(card.b) + ' < ' + Math.round(sheet.t));
  await p.locator('[data-pickclose]').tap();
  ok('✕ closes', (await p.locator('[data-pickcard], [data-pin]').count()) === 0 && (await p.locator('[data-leave]').count()) === 1);
  await p.touchscreen.tap(60, 330);
  await named(p);
  const til2 = await name(p);
  await p.locator('[data-pickto]').tap();
  await p.waitForSelector('[data-plan]');
  await trips(p);
  const v3 = await values(p);
  ok('new destination from the trip map', v3[0] === fra2 && v3[1] === til2, v3.join(' → '));
  await ctx.close();
}

// 2. phone: only a destination → the trip starts where you are
{
  const { ctx, p } = await page({ width: 390, height: 780 }, { mobile: true, geo: true });
  await p.locator('[data-pickmap]').tap();
  await p.waitForSelector('.leaflet-container');
  // a slow name: tapping the button before it arrives still counts
  await p.evaluate(() => { window.__nameMs = 900; });
  await p.touchscreen.tap(200, 350);
  await p.waitForSelector('[data-pickcard]');
  const busy = await name(p);
  await p.locator('[data-pickto]').tap();
  await p.waitForSelector('[data-plan]');
  await trips(p);
  const v = await values(p);
  ok('early tap waits for the name', busy === 'Finner stedet…' && /^Vei/.test(v[1]), busy + ' → ' + v[1]);
  ok('start is my position', v[0] === 'Vei 60.39, Kommune', v[0]);
  // no address nearby → coordinates
  await p.evaluate(() => { window.__nameMs = 0; window.__noName = true; });
  await p.locator('[data-pickmap]').tap();
  await p.waitForSelector('.leaflet-container');
  await p.waitForTimeout(300);
  await p.touchscreen.tap(60, 300);
  await named(p);
  ok('no address: coordinates', /^Punkt \d+\.\d{3}° N -?\d+\.\d{3}° Ø$/.test(await name(p)), await name(p));
  ok('says the nearest road is used', (await p.locator('[data-picknoaddr]').count()) === 1);
  await p.locator('[data-back]').tap();
  const v2 = await values(p);
  ok('back without choosing changes nothing', v2.join() === v.join());
  await ctx.close();
}

// 3. side by side: straight on the map
{
  const { ctx, p } = await page({ width: 1180, height: 820 });
  ok('no map button beside the map', (await p.locator('[data-pickmap]').count()) === 0);
  await p.screenshot({ path: SHOTS + '/pick-wide-empty.png' });
  // a double click zooms and picks nothing
  await p.mouse.dblclick(800, 400);
  await p.waitForTimeout(700);
  ok('double click only zooms', (await p.locator('[data-pickcard]').count()) === 0);
  // dragging the map picks nothing
  await p.mouse.move(800, 400); await p.mouse.down(); await p.mouse.move(700, 340, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(500);
  ok('dragging picks nothing', (await p.locator('[data-pickcard]').count()) === 0);
  await p.mouse.click(760, 450);
  await named(p);
  const fra = await name(p);
  await p.screenshot({ path: SHOTS + '/pick-wide.png' });
  await p.locator('[data-pickfrom]').click();
  await p.waitForFunction(() => document.querySelector('input[type=text]').value);
  await p.waitForTimeout(300);
  await p.mouse.click(900, 250, { button: 'right' });
  await named(p);
  const til = await name(p);
  await p.locator('[data-pickto]').click();
  await trips(p);
  const v = await values(p);
  ok('from and to', v[0] === fra && v[1] === til && fra !== til, v.join(' → '));
  // with a trip open: a new place goes back to the list for the new trip
  await openTrip(p, 0);
  await p.waitForTimeout(400);
  await p.mouse.click(620, 700);
  await named(p);
  const til2 = await name(p);
  await p.locator('[data-pickto]').click();
  await p.waitForSelector('[data-plan]');
  await trips(p);
  ok('new destination with a trip open', (await values(p)).join() === [fra, til2].join(), (await values(p)).join(' → '));
  await ctx.close();
}

// 4. a tap on an alternative route switches trip, it does not pick a place
{
  const { ctx, p } = await page({ width: 1180, height: 820 });
  await p.evaluate(() => localStorage.setItem('fn_gmaps_key', 'mock-key'));
  await p.reload({ waitUntil: 'domcontentloaded' });
  const inputs = p.locator('input[type=text]');
  await inputs.nth(0).fill('Bergen');
  await p.locator('text=Bergen, Vestland').first().click();
  await inputs.nth(1).fill('Ålesund');
  await p.locator('text=Ålesund, Møre og Romsdal').first().click();
  await trips(p);
  await p.waitForTimeout(400);
  const alts = await p.locator('[data-maplabel]').count();
  // a point on an unselected (grey) route, clear of the selected one and labels
  const at = await p.evaluate(() => {
    const grey = [...document.querySelectorAll('.leaflet-overlay-pane path')].filter(e => e.getAttribute('stroke-width') === '22');
    for (const e of grey) {
      const len = e.getTotalLength(), m = e.getScreenCTM();
      for (let k = 1; k < 40; k++) {
        const q = e.getPointAtLength(len * k / 40), x = q.x * m.a + m.e, y = q.y * m.d + m.f;
        if (document.elementFromPoint(x, y) === e) return [x, y];
      }
    }
    return null;
  });
  if (alts < 2 || !at) ok('alternative on the map', false, 'none to tap (' + alts + ')');
  else {
    const sel = () => p.locator('[data-maplabel][data-sel]').getAttribute('data-alt');
    const s0 = await sel();
    await p.mouse.click(at[0], at[1]);
    await p.waitForTimeout(600);
    ok('route tap switches, picks nothing', (await sel()) !== s0 && (await p.locator('[data-pickcard]').count()) === 0);
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
