import type { Locator } from '@playwright/test';

type Pick = string | { label?: string; index?: number; value?: string };

/**
 * Picks from a dropdown, whichever it is (ADR 0296): the phone's own menu for a short list, or the kit's searchable box
 * for a long one (machines, people, codes). Same arguments as `selectOption`: a value or label, `{ label }`, `{ value }`
 * or `{ index }` (0 is the empty choice in both).
 */
export async function choose(field: Locator, pick: Pick): Promise<void> {
  if ((await field.evaluate((el) => el.tagName)) === 'SELECT') {
    await field.selectOption(pick);
    return;
  }
  await field.click();
  const list = field.page().locator(`[id="${await field.getAttribute('aria-controls')}"]`);
  if (typeof pick === 'object' && pick.index !== undefined) {
    await list.getByRole('option').nth(pick.index).click();
    return;
  }
  if (typeof pick === 'object' && pick.label !== undefined) {
    await field.fill(pick.label);
    await list.getByRole('option', { name: pick.label, exact: true }).first().click();
    return;
  }
  const value = typeof pick === 'string' ? pick : (pick.value ?? '');
  await list
    .locator(`[role="option"][data-value="${value}"]`)
    .or(list.getByRole('option', { name: value, exact: true }))
    .first()
    .click();
}
