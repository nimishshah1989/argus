import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ratio, readTokens } from '../contrast.js';
import { EntityChip } from './entity-chip.js';
import { MACHINE_KINDS, machineKind } from './segment.js';

/** ADR 0150: every category in the plant's machine register (the 14 Dec export's five sheets) and the kind it wears. */
const REGISTER: Record<string, string> = {
  'Vertical Machining Center': 'vmc',
  'Vertical Double Column Machining Center': 'vmc',
  'CAM Profile Machine': 'vmc',
  'Turning Center': 'turning',
  'Vertical Turning Lathe': 'turning',
  Turnmill: 'turning',
  'Cnc Sliding Head  Automatic Lathe': 'turning',
  'Horizontal Machining Center': 'hmc',
  'CNC Internal Grinding': 'grinding',
  'CNC Surface Grinding': 'grinding',
  'CNC Angular Grinding': 'grinding',
  'Cylinderical rotary Grinding': 'grinding',
  'Centerless Grinding Machine': 'grinding',
  'WaterJet CNC': 'other',
  Robot: 'robot',
  Bandsaw: 'conventional',
  Lathe: 'conventional',
  Drilling: 'conventional',
  'Radial Drill': 'conventional',
  'Hydraulic Press': 'conventional',
  Broaching: 'conventional',
  'Circular Cutting': 'conventional',
  'Plate Cutting': 'conventional',
  'Ultrasonic Washing': 'process',
  Blasting: 'process',
  Marking: 'process',
  'Laser Marking': 'process',
  'Magnetic Deburring': 'process',
  'Polishing Head': 'process',
  'Hydrostatic Test Pump': 'process',
  'Helium Testing': 'process',
  'Copper Spray': 'process',
  Stabilizer: 'utility',
  'Air Dryer': 'utility',
  'Air Compressor': 'utility',
  'Air Receiver Tank': 'utility',
  UPS: 'utility',
  'Diesel generator': 'dg',
  'DG Sets': 'dg',
};

describe('machine kind (ADR 0150)', () => {
  it('names every register category by its own kind', () => {
    const got = Object.fromEntries(
      Object.keys(REGISTER).map((category) => [category, machineKind({ category })]),
    );
    expect(got).toEqual(REGISTER);
  });

  it('falls back to the segment, then the code, then the plain gear', () => {
    expect(machineKind({ seg: 'util' })).toBe('utility');
    expect(machineKind({ seg: 'cnc', code: 'TC-42' })).toBe('turning');
    expect(machineKind({ code: 'VC-58' })).toBe('vmc');
    expect(machineKind({ code: 'HMC-3' })).toBe('hmc');
    expect(machineKind({ code: 'DG-1' })).toBe('dg');
    expect(machineKind({ code: 'X-9' })).toBe('other');
    expect(machineKind({ category: 'Something new', code: 'TC-1' })).toBe('turning');
  });

  it('puts the kind on a machine chip, with its own icon, and never on a person', () => {
    const chip = html(
      createElement(EntityChip, { kind: 'machine', id: 'm', label: 'TC-4', category: 'Turnmill' }),
    );
    expect(chip).toContain('data-mkind="turning"');
    expect(chip).toContain('class="v2-mkind"');
    const gear = html(createElement(EntityChip, { kind: 'machine', id: 'm', label: 'Q-1' }));
    expect(gear).toContain('data-mkind="other"');
    const person = html(createElement(EntityChip, { kind: 'person', id: 'p', label: 'A B' }));
    expect(person).not.toContain('data-mkind');
  });
});

describe('machine kind colours (ADR 0150)', () => {
  const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
  const chipCss = readFileSync(new URL('./entity-chip.css', import.meta.url), 'utf8');
  const { light, dark } = readTokens(css);
  const hex = (tokens: Record<string, string>, name: string): string => {
    const value = tokens[`color-v2-${name}`];
    if (!value || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${name} is not a hex colour`);
    return value;
  };
  for (const [theme, tokens] of Object.entries({ light, dark })) {
    it(`reads every kind at 4.5:1 on the panel and 3:1 on its tint, the code at 4.5:1 on the tint, in ${theme}`, () => {
      const bad = MACHINE_KINDS.flatMap((kind) => {
        const ink = hex(tokens, `kind-${kind}`);
        const tint = hex(tokens, `kind-${kind}-tint`);
        return [
          ratio(ink, hex(tokens, 'panel')) < 4.5 ? `${kind} on panel` : null,
          ratio(ink, tint) < 3 ? `${kind} on its tint` : null,
          ratio(hex(tokens, 'ink'), tint) < 4.5 ? `code on ${kind} tint` : null,
        ].filter(Boolean);
      });
      expect(bad).toEqual([]);
    });
  }

  it('gives every kind its two colours on the chip', () => {
    for (const kind of MACHINE_KINDS) {
      expect(chipCss).toContain(`[data-mkind='${kind}']`);
      expect(chipCss).toContain(`var(--color-v2-kind-${kind}-tint)`);
    }
  });

  it('keeps every kind apart from the meaning colours (loss, gain, risk, planned, decision)', () => {
    const meaning = ['loss', 'gain', 'risk', 'plan', 'decide'].map((k) => hex(light, k));
    const kinds = MACHINE_KINDS.filter((k) => k !== 'other').map((k) => hex(light, `kind-${k}`));
    expect(kinds.filter((k) => meaning.includes(k))).toEqual([]);
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});
