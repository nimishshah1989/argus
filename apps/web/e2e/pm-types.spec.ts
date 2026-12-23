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
  await expect(page.getByRole('heading', { name: t('pmtypes.title'), exact: true })).toBeVisible();

  await page.goto(`/analytics/machines/${machine.code}`);
  await page.getByRole('button', { name: t('pmtypes.machine.add') }).click();
  const form = page.locator('.v2-ptype-form');
  await form.getByLabel(t('pmtypes.field.name'), { exact: true }).fill(name);
  await form.getByLabel(t('pmtypes.field.points')).fill('Oil level\nNo loose cable');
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
