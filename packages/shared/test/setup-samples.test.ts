import { describe, expect, it } from 'vitest';
import { SETUP_SAMPLES, SETUP_TEMPLATES, SETUP_TEMPLATE_STEPS } from '../src/setup.js';

/** The sample rows on a list's upload panel (S83) are a filled template: they must load as they read. */
describe('setup sample rows', () => {
  for (const step of SETUP_TEMPLATE_STEPS) {
    it(`${step}: two rows, only the template's columns, every required one filled, choices allowed`, () => {
      const columns = SETUP_TEMPLATES[step];
      const rows = SETUP_SAMPLES[step];
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        for (const key of Object.keys(row)) expect(columns.map((c) => c.key)).toContain(key);
        for (const c of columns.filter((c) => c.required)) expect(row[c.key], c.key).toBeTruthy();
        for (const c of columns.filter((c) => c.choices && row[c.key] !== undefined))
          expect(c.choices, c.key).toContain(row[c.key]);
      }
    });
  }
});
