// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { SAMPLE } from './sample.js';
import { DatesTable } from './Table.js';

const table = (rows: typeof SAMPLE.items) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(DatesTable, {
        rows,
        today: SAMPLE.today,
        openId: null,
        onOpen: () => undefined,
      }),
    ),
  );

describe('the PM dates list', () => {
  const base = SAMPLE.items[0]!;
  const same = [0, 1, 2].map((n) => ({
    ...base,
    id: `${base.id.slice(0, -1)}${n}`,
    planTitle: 'Preventive maintenance (CE-MTN-F-02)',
    cell: '7',
  }));

  it('says a plan shared by every row once, above the table, not in a column', () => {
    const html = table(same);
    expect(html).toContain('Every date in this list is Preventive maintenance (CE-MTN-F-02).');
    expect(html).not.toContain('PM plan');
    expect(html.split('Preventive maintenance (CE-MTN-F-02)')).toHaveLength(2);
  });

  it('keeps the plan column when the rows have different plans', () => {
    const html = table([...same, { ...base, planTitle: 'Spindle check' }]);
    expect(html).toContain('PM plan');
    expect(html).not.toContain('Every date in this list is');
  });

  it('names the number under the machine as its cell', () => {
    expect(table(same)).toContain('Cell 7');
  });
});
