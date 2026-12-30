import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SETUP_SAMPLES,
  SETUP_STEPS,
  isSetupTemplateStep,
  SETUP_TEMPLATES,
  type SetupPreview,
} from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Every setup template makes a round trip (S83): download it, fill its two sample rows under its own headings,
 * upload it, and the preview takes both rows with no error; Load saves them. Steps run in order, so a machine's
 * segment and group come from the samples loaded before it. Every name and code is invented.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
const headers = (extra: Record<string, string> = {}) => ({
  host: 'plant-b.localhost',
  authorization: `Bearer ${admin()}`,
  ...extra,
});

describe('setup template round trip', () => {
  // In the order a new company fills them (the setup page's), so each file finds what it names.
  const order = SETUP_STEPS.filter(isSetupTemplateStep);
  for (const step of order) {
    it(`${step}: the downloaded template, filled with its sample rows, previews and loads`, async () => {
      const got = await f.app.inject({
        method: 'GET',
        url: `/api/v1/setup/templates/${step}`,
        headers: headers(),
      });
      expect(got.statusCode, got.body).toBe(200);
      const sheet = await readSheet(got.rawPayload);
      const heads = (sheet[0] ?? []).map((cell) => String(cell ?? '').replace(/ \*$/, ''));
      const keyOf = new Map(SETUP_TEMPLATES[step].map((c) => [c.header, c.key]));
      expect(
        heads.every((h) => keyOf.has(h)),
        heads.join('|'),
      ).toBe(true);
      const rows = SETUP_SAMPLES[step].map((sample) =>
        heads.map((h) => sample[keyOf.get(h)!] ?? ''),
      );
      const bytes = Buffer.from(workbookBytes([{ name: 'Sheet1', rows: [heads, ...rows] }]));
      const previewed = await f.app.inject({
        method: 'POST',
        url: `/api/v1/setup/${step}/preview`,
        headers: headers({
          'content-type': 'application/octet-stream',
          'x-file-name': `${step}.xlsx`,
        }),
        payload: bytes,
      });
      expect(previewed.statusCode, previewed.body).toBe(200);
      const preview = previewed.json() as SetupPreview;
      const problems = preview.rows
        .filter((r) => r.state === 'error')
        .map((r) => `${r.row}: ${r.problem}`);
      expect(problems.join(' | ')).toBe('');
      expect(
        preview.counts.new + preview.counts.change + preview.counts.same,
      ).toBeGreaterThanOrEqual(2);
      const applied = await f.call(
        'POST',
        `/api/v1/setup/batches/${preview.batchId}/apply`,
        admin(),
      );
      expect(applied.statusCode, applied.body).toBe(200);
      // The same file again finds every row it loaded: nothing new, nothing refused.
      const again = await f.app.inject({
        method: 'POST',
        url: `/api/v1/setup/${step}/preview`,
        headers: headers({
          'content-type': 'application/octet-stream',
          'x-file-name': `${step}.xlsx`,
        }),
        payload: bytes,
      });
      expect(again.statusCode, again.body).toBe(200);
      const second = (again.json() as SetupPreview).counts;
      expect(second.new + second.error, JSON.stringify(second)).toBe(0);
    });
  }
});
