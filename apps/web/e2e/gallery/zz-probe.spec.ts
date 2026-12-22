import { test } from '@playwright/test';
import { mockPlant } from './plant-mock.js';
import { readFileSync } from 'node:fs';
const keyOf = (n: string) => JSON.parse(readFileSync(new URL(`../../../../fixtures/answer-key/${n}.json`, import.meta.url), 'utf8'));
test('probe', async ({ page }) => {
  await mockPlant(page);
  const fig = (k: string) => ({ key: k, screen: k, owner: 40, status: 'ready', value: keyOf(k), drill: { type: 'ticket', ids: [] } });
  await page.route('**/api/v1/analytics/figures**', (r) => r.fulfill({ json: { asOf: '2026-11-11', profile: {}, excludedMachines: 0,
    rows: { machines: 125, moves: 0, tickets: 2, tasks: 0, reports: 0, people: 0 }, figures: ['a1-bd-pm','a2-category-cell','a3-mttr-mtbf'].map(fig) } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/analytics/breakdowns?screen=a1-bd-pm');
  for (let i = 0; i < 25; i++) { await page.waitForTimeout(250);
  console.log('PROBE', i, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-chart-state]')].slice(0, 3).map((e) => {
    const el = e as HTMLElement; const svg = el.querySelector('svg'); const r = el.getBoundingClientRect();
    return [el.dataset.chartState, Math.round(r.width), Math.round(r.height), svg?.getAttribute('width'), svg?.getAttribute('height'), el.parentElement?.clientWidth, !!el.closest('details:not([open])')]; })))); }
});
