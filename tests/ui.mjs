// Shared steps for the browser tests: the search screen plans by itself
// (no button), lists trip suggestions, and a tap opens one.
const detailShown = () => [...document.querySelectorAll('div')].some(e => e.style.fontSize === '46px');

// Wait until the trip list answers the current inputs (or the search failed)
export async function trips(p, timeout = 20000) {
  await p.waitForFunction(() => {
    if (document.querySelector('[data-error]')) return true;
    const e = document.querySelector('[data-trips]');
    return e && e.dataset.state === 'ok';
  }, null, { timeout });
}

// Open a trip: by index, or the first card containing the text
export async function openTrip(p, which = 0) {
  if (!(await p.locator('[data-plan]').count())) await toSearch(p);
  await trips(p);
  const cards = p.locator('[data-trip]');
  const card = typeof which === 'number' ? cards.nth(which) : cards.filter({ hasText: which }).first();
  await card.click();
  await p.waitForFunction(detailShown, null, { timeout: 15000 });
}

// What the old "Find route" button did: plan, then show the best trip
export async function search(p, which = 0) {
  await trips(p);
  if (await p.locator('[data-error]').count()) return;
  await openTrip(p, which);
}

// Back to the search screen (tab bar, or the detail's back link)
export async function toSearch(p) {
  if (await p.locator('[data-plan]').count()) return;
  const back = p.locator('[data-back]');
  if (await back.count()) await back.first().click();
  else await p.locator('div:text-is("Reise"), div:text-is("Travel")').first().click();
  await p.waitForSelector('[data-plan]');
}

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
