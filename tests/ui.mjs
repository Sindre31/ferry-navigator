// Shared steps for the browser tests: the search screen searches when Søk
// ([data-search]) is pressed, lists trip suggestions, and a tap opens one.
// the trip page shows the departure time in [data-leave]
const detailShown = () => !!document.querySelector('[data-leave]');

// Wait until the trip list answers the current inputs (or the search failed)
export async function trips(p, timeout = 20000) {
  await p.waitForFunction(() => {
    if (document.querySelector('[data-error]')) return true;
    // nothing is searched before Søk is pressed
    const b = document.querySelector('[data-search]:not([data-busy])');
    const l = document.querySelector('[data-trips]');
    if (b && l && l.dataset.state === 'pending') b.click();
    const e = document.querySelector('[data-trips]');
    return e && e.dataset.state === 'ok';
  }, null, { timeout });
}

// Open a trip: by index, or the first card containing the text
export async function openTrip(p, which = 0, { details = true } = {}) {
  if (!(await p.locator('[data-plan]').count())) await toSearch(p);
  await trips(p);
  const cards = p.locator('[data-trip]');
  const card = typeof which === 'number' ? cards.nth(which) : cards.filter({ hasText: which }).first();
  await card.click();
  await p.waitForFunction(detailShown, null, { timeout: 15000 });
  if (details) await openDetails(p);
}

// A trip opens on the map with a short sheet; this pulls up every leg
export async function openDetails(p) {
  if ((await p.locator('[data-detail]').getAttribute('data-open')) === '1') return;
  await p.locator('[data-details]').click();
  await p.waitForSelector('[data-legs]');
}

// What the old "Find route" button did: plan, then show the best trip
export async function search(p, which = 0) {
  await trips(p);
  if (await p.locator('[data-error]').count()) return;
  await openTrip(p, which);
}

// Back to the search screen: there are no tabs, only back links
// (timetable → trip → search)
export async function toSearch(p) {
  for (let i = 0; i < 3 && !(await p.locator('[data-plan]').count()); i++) {
    const nav = p.locator('div:text-is("✕")');
    if (await p.locator('[data-back]').count()) await p.locator('[data-back]').first().click();
    else if (await nav.count()) await nav.first().click();
    await p.waitForTimeout(150);
  }
  await p.waitForSelector('[data-plan]');
}
// The trip page's departure time
export const leaveTime = p => p.locator('[data-leave]').first().textContent();
// Departure chips under a ferry leg: [{ t, sel }]
export const depChips = p => p.$$eval('[data-dep]', els => els.map(e => ({ t: e.textContent, sel: e.dataset.sel === '1' })));
export const clickDep = (p, i) => p.locator('[data-dep]').nth(i).click();

async function openPanel(p, icon) {
  await toSearch(p);
  const chip = p.locator('[data-plan] div').filter({ hasText: new RegExp('^' + icon) }).last();
  const open = (await chip.textContent()).includes('▴');
  if (!open) await chip.click();
}
// Time mode (Nå / Avreise / Ankomst) and optional time and date
export async function when(p, label, { time, date } = {}) {
  await openPanel(p, '🕒');
  if (label) await p.locator(`div:text-is("${label}")`).click();
  if (date) await p.locator('input[type=date]').fill(date);
  if (time) await p.locator('input[type=time]').fill(time);
}
export async function openWhen(p) { await openPanel(p, '🕒'); }
// the quay buffer sits in the same panel as the time
export async function buffer(p, v) {
  await openPanel(p, '🕒');
  if (v != null) await p.locator(`[data-buffer="${v}"]`).click();
}
