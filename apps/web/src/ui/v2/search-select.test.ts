// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { ChoiceControl } from './choice-control.js';
import { matchOptions, SEARCH_FROM, type SearchOption } from './search-select.js';

/** Bhaven's demo note D7 (ADR 0296): one field per choice, never a search box over a menu. */
const machines: SearchOption[] = Array.from({ length: 20 }, (_, i) => ({
  value: `m${i + 1}`,
  label: `VC-${String(i + 1).padStart(2, '0')}`,
}));
const draw = (props: Partial<Parameters<typeof ChoiceControl>[0]>) =>
  renderToStaticMarkup(
    createElement(ChoiceControl, {
      id: 'pick',
      value: '',
      options: machines,
      empty: 'Select…',
      onChange: () => {},
      ...props,
    }),
  );

describe('matchOptions', () => {
  it('narrows by the label or the value, any case, and keeps the chosen one', () => {
    // ADR 0353: a code however it is typed, the code that is the text first ("vc-1" is VC-01).
    expect(matchOptions(machines, 'vc-1').map((o) => o.label)).toEqual([
      'VC-01',
      'VC-10',
      'VC-11',
      'VC-12',
      'VC-13',
      'VC-14',
      'VC-15',
      'VC-16',
      'VC-17',
      'VC-18',
      'VC-19',
    ]);
    expect(matchOptions(machines, 'm20').map((o) => o.label)).toEqual(['VC-20']);
    expect(matchOptions(machines, 'VC10').map((o) => o.label)).toEqual(['VC-10']);
    expect(matchOptions(machines, 'vc 010').map((o) => o.label)).toEqual(['VC-10']);
    expect(matchOptions(machines, 'zzz', 'm3').map((o) => o.value)).toEqual(['m3']);
    expect(matchOptions(machines, '  ')).toHaveLength(20);
  });
});

describe('ChoiceControl', () => {
  it('draws one box with its list for a long list, and no second search box', () => {
    const html = draw({});
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).toContain('role="combobox"');
    expect(html).not.toContain('<select');
    expect(html).toContain('data-value="m20"');
    expect(html).toContain('placeholder="Select…"');
  });

  it('keeps the phone’s own menu for a short list', () => {
    const html = draw({ options: machines.slice(0, SEARCH_FROM - 1) });
    expect(html).toContain('<select');
    expect(html).not.toContain('<input');
  });

  it('shows the chosen machine in the box, and the groups as headings', () => {
    const html = draw({
      value: 'm2',
      groups: [
        { label: 'Used last', options: [machines[1]!] },
        { label: 'All', options: machines.filter((m) => m.value !== 'm2') },
      ],
    });
    expect(html).toContain('value="VC-02"');
    expect(html).toContain('Used last');
    expect(html.indexOf('data-value="m2"')).toBeLessThan(html.indexOf('data-value="m1"'));
  });

  it('a field that takes a typed word is always the box', () => {
    const html = draw({ options: machines.slice(0, 3), typed: true });
    expect(html).toContain('role="combobox"');
  });
});
