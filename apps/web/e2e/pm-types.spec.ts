import { expect, test } from './test.js';
import { signIn } from './fixtures.js';
import { pmSettingsMachine } from './fixtures-pm.js';

/**
 * PM30 and PM31 (ADR 0278): the admin has a list of PM types, and a machine page lists every PM of that machine. The
 * journey adds one for one machine alone, so no other spec's calendar or PM list gains a row.
 */
test('a PM added on a machine page stays there, and its check is ticked on the Floor', async ({
  page,
  t,
}, testInfo) => {
  const machine = pmSettingsMachine(testInfo.project.name);
  const name = 'Daily look-over';
  await signIn(page, 'admin');
  await page.goto('/settings/pm-types');
  await expect(page.getByRole('heading', { name: t('pmsetup.title'), exact: true })).toBeVisible();

  await page.goto(`/analytics/machines/${machine.code}`);
  await page.getByRole('button', { name: t('pmtypes.machine.add') }).click();
  const form = page.locator('.v2-ptype-form');
  await form.getByLabel(t('pmtypes.field.name'), { exact: true }).fill(name);
  // Two points: one typed, one more row for the other.
  await form.getByLabel(t('pmtypes.point.of', { n: 1 }), { exact: true }).fill('Oil level');
  await form.getByRole('button', { name: t('pmtypes.point.addTick') }).click();
  await form.getByLabel(t('pmtypes.point.of', { n: 2 }), { exact: true }).fill('No loose cable');
  await form.getByLabel(t('pmtypes.field.every')).selectOption('1');
  await form.getByRole('button', { name: t('kit.crud.save') }).click();
  await expect(form).toBeHidden();

  await page.reload();
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('2 points');
  await expect(row).toContainText(t('pmtypes.machine.onlyHere'));

  // It is a check, so it waits on the Floor today: every point answered, saved once, and what is wrong can be reported.
  await page.goto('/floor/pm');
  const card = page
    .getByRole('listitem')
    .filter({ hasText: machine.code })
    .filter({ hasText: name });
  await card.getByRole('button', { name: t('pmtypes.tick.start') }).click();
  const save = card.getByRole('button', { name: t('pmtypes.tick.save') });
  await expect(save).toBeDisabled();
  await card.getByRole('button', { name: t('pmtypes.tick.allOk') }).click();
  const second = card.getByRole('group', { name: 'No loose cable' });
  await second.getByRole('button', { name: t('pmtypes.tick.notOk') }).click();
  await save.click();
  await expect(card).toContainText(t('pmtypes.tick.wrong', { points: 'No loose cable' }));
  await expect(card.getByRole('link', { name: t('pmtypes.tick.report') })).toHaveAttribute(
    'href',
    `/floor?m=${machine.code}`,
  );
});

/** A Monday about ten months on: a working day no other spec's calendar shows. */
function farMonday(): string {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 300);
  day.setUTCDate(day.getUTCDate() + ((8 - day.getUTCDay()) % 7));
  return day.toISOString().slice(0, 10);
}

/** PM setup (ADR 0278, second addendum): one page per kind of machine, and the day a PM comes next on each of them. */
test('the head sets the day the full PM comes next on one machine of a kind', async ({
  page,
  t,
}, testInfo) => {
  const machine = pmSettingsMachine(testInfo.project.name);
  await signIn(page, 'head');
  await page.goto('/settings/pm-types');
  await page
    .getByRole('group', { name: t('pmsetup.kind') })
    .getByRole('button', { name: machine.category })
    .click();
  const full = page.getByRole('listitem').filter({ hasText: t('pmtypes.machine.full') });
  // The PMs themselves are the admin's; a head sets machines and dates.
  await expect(page.getByRole('button', { name: t('pmtypes.add') })).toHaveCount(0);
  await full.getByRole('button', { name: t('pmsetup.who.open') }).click();

  const save = page.getByRole('button', { name: t('pmsetup.save_one', { count: 1 }) });
  await expect(save).toHaveCount(0);
  await page.getByLabel(t('pmsetup.nextOf', { name: machine.code })).fill(farMonday());
  await save.click();
  const row = page.getByRole('row').filter({ hasText: machine.code });
  // The row prints the day and month, and the year only when it is not this year (so no year from 1 Jan 2027 on).
  const next = new Date(`${farMonday()}T12:00:00Z`);
  const dayMonth = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(next);
  await expect(row).toContainText(dayMonth);
  await expect(row).not.toContainText(t('pmsetup.cell.about', { day: '|' }).split('|')[1]!);
});
