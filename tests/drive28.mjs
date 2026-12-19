// Fra: after your position is filled in you can still type another start,
// and a position that arrives late never overwrites what you typed.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8741/index.html';
const browser = await chromium.launch();
const errors = [];
const ok = (label, cond, extra = '') => console.log(label + ':', cond ? 'OK' : 'FAIL', extra);
const fraVal = p => p.locator('input[type=text]').first().inputValue();

async function page(delayMs = 0) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true,
    geolocation: { latitude: 60.39, longitude: 5.32 }, permissions: ['geolocation'],
  });
  if (delayMs) await ctx.addInitScript(ms => {
    const g = navigator.geolocation, orig = g.getCurrentPosition.bind(g);
    g.getCurrentPosition = (ok, err, o) => { window.__geoCalls = (window.__geoCalls || 0) + 1; setTimeout(() => orig(ok, err, o), ms); };
  }, delayMs);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('input[type=text]', { timeout: 10000 });
  return { ctx, p };
}
async function pickTo(p) {
  await p.locator('input[type=text]').nth(1).fill('Ålesund');
  await p.locator('text=Ålesund, Møre og Romsdal').first().click();
}

// 1. the reported bug: position filled in → clear Fra → type another start
{
  const { ctx, p } = await page();
  await pickTo(p);
  await p.waitForFunction(() => document.querySelector('input[type=text]').value === 'Testveien 1, Bergen', null, { timeout: 8000 });
  const fra = p.locator('input[type=text]').first();
  await fra.click();
  await fra.fill('');
  await p.waitForTimeout(1200);
  ok('cleared Fra is not refilled with my position', (await fraVal(p)) === '', await fraVal(p));
  ok('"Min posisjon" offered under Fra', (await p.locator('[data-myloc]').count()) === 1);
  await fra.pressSequentially('Før', { delay: 60 });
  await p.locator('text=Førde, Sunnfjord').first().click();
  await p.waitForTimeout(1200);
  ok('typed start kept', (await fraVal(p)) === 'Førde, Sunnfjord', await fraVal(p));
  ok('"Min posisjon" hidden once a start is picked', (await p.locator('[data-myloc]').count()) === 0);
  await p.waitForSelector('[data-tripcard], [data-trip]', { timeout: 15000 }).catch(() => {});
  const hdr = await p.evaluate(() => [...document.querySelectorAll('input[type=text]')].map(e => e.value));
  ok('trip planned from the typed start', hdr[0] === 'Førde, Sunnfjord' && hdr[1].startsWith('Ålesund'), hdr.join(' → '));
  // backspacing it away again keeps Fra empty too
  await fra.click();
  await fra.press('End');
  for (let i = 0; i < 20; i++) await fra.press('Backspace');
  await p.waitForTimeout(1200);
  ok('backspaced Fra stays empty', (await fraVal(p)) === '', await fraVal(p));
  await ctx.close();
}

// 2. slow GPS: start typing while the position is on its way
{
  const { ctx, p } = await page(1500);
  await pickTo(p);
  await p.waitForFunction(() => window.__geoCalls === 1, null, { timeout: 5000 });
  const fra = p.locator('input[type=text]').first();
  await fra.click();
  await fra.pressSequentially('Ber', { delay: 60 });
  await p.waitForTimeout(2500);
  ok('late position does not overwrite typing', (await fraVal(p)) === 'Ber', await fraVal(p));
  await p.locator('text=Bergen, Vestland').first().click();
  await p.waitForTimeout(500);
  ok('picked start kept', (await fraVal(p)) === 'Bergen, Vestland', await fraVal(p));
  // asking for it yourself still works
  await fra.fill('');
  await p.locator('[data-myloc]').click();
  await p.waitForFunction(() => document.querySelector('input[type=text]').value === 'Testveien 1, Bergen', null, { timeout: 8000 });
  ok('"Min posisjon" fills my position', true);
  await ctx.close();
}

await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
