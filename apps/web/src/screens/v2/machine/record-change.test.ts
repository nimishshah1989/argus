// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import type { Me } from '../../../api.js';
import { plantDay, RecordChange, recordsChanges } from './RecordChange.js';

/** "Record a change" on the Machine page (wireframe S31, insight 10). */
const me = (role: string, shared = false) =>
  ({ id: 'l1', role, actingPersonId: 'p1', shared }) as unknown as Me;

describe('Record a change', () => {
  it('is for the maintenance head and admin only', () => {
    const roles = ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board'];
    expect(roles.filter((role) => recordsChanges(me(role)))).toEqual(['head', 'admin']);
    expect(recordsChanges(undefined)).toBe(false);
  });

  it("defaults to the plant's day, not the browser's", () => {
    // 20:00 UTC on 13 Dec is already 14 Dec in India.
    expect(plantDay('Asia/Kolkata', new Date('2026-12-13T20:00:00Z'))).toBe('2026-12-14');
    expect(plantDay('UTC', new Date('2026-12-13T20:00:00Z'))).toBe('2026-12-13');
  });

  it('draws its button, with the sheet closed', () => {
    const html = renderToStaticMarkup(
      h(RecordChange, { machineId: 'm1', code: 'VC-17', timeZone: 'Asia/Kolkata' }),
    );
    expect(html).toContain('>Record a change<');
    expect(html).not.toContain('Record the change');
  });
});
