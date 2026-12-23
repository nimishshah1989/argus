// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { fill } from '../../../i18n/fill.js';
import { realReply } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { parseRegister } from '../rows-behind/register-scope.js';
import { bareCell } from '../cell-name.js';
import { registersModel } from './adapter.js';

const t: Translate = (key, values) =>
  fill((en as Record<string, string>)[key] ?? key, values ?? {});
const model = registersModel(realReply(), t)!;

/** Nimish, 23 Dec: the "26" box on CNC opened all 36 machines of every register. */
describe('the boxes on a register page', () => {
  it('each open that register’s own machines, never every register’s', () => {
    const listing = model.pages.filter((page) => page.drill);
    expect(listing.length).toBeGreaterThan(1);
    for (const page of listing) {
      expect(parseRegister(page.drill?.figure ?? ''), page.id).toBe(page.id);
      expect(page.kpis.length, page.id).toBeGreaterThan(0);
      for (const kpi of page.kpis) {
        expect(kpi.drill, `${page.id} ${kpi.label}`).toBeUndefined();
        expect(kpi.link?.href, `${page.id} ${kpi.label}`).toBe(
          `?register=${page.id}&drawer=figure:${encodeURIComponent(page.drill?.figure ?? '')}`,
        );
      }
    }
  });
});

describe('a cell already named "Cell C"', () => {
  it('reads "Cell C" once the word is put back', () => {
    for (const name of ['Cell C', 'cell-6', 'C', 'CELL B']) {
      expect(fill(en['v2m.reg.cell'], { n: bareCell(name) })).not.toMatch(/cell\s*cell/i);
    }
    expect(fill(en['v2m.reg.cell'], { n: bareCell('Cell C') })).toBe('Cell C');
  });
});
