import { describe, expect, it } from 'vitest';
import { pmChecklistSchema } from '@uptimo/shared/pm';
import { parsePmToolkit } from './pm-toolkit.js';

/** A made-up tool page: the shape of the plant's tool, with invented texts, codes and people. */
const PAGE = `<html><script>
const X = 1;
REF = {"types":{"TT":{"title":"Test Turner","sections":[
  {"name":"Mechanical","items":[[1,"Wipe the \\"made-up\\" slide."],[2,"Check the {made-up} belt."]]},
  {"name":"Electrical / Electronics","items":[[3,"Clean the panel."]]}],
  "meas":[{"no":4,"label":"Backlash","fields":[{"id":"bx","label":"X"},{"id":"bz","label":"Z"}]}]},
 "GG":{"title":"Test Grinder","sections":[{"name":"Mechanical","items":[[1,"Dress the wheel."]]}],"meas":[]}},
 "machines":[{"id":"TT-01","t":"TT","sn":"made-up-serial"},{"id":" GG-02 ","t":"GG"}],
 "team":[{"name":"Made-up Person"}]};
function f() { return "}"; }
</script></html>`;

describe('the PM report tool read as data (ADR 0275)', () => {
  const toolkit = parsePmToolkit(PAGE);

  it('reads each form: points with their text and section, then the readings in mm', () => {
    const turner = toolkit.types.find((t) => t.code === 'TT')!;
    expect(turner.title).toBe('Test Turner');
    expect(turner.items[0]).toEqual({
      id: '1',
      kind: 'tick',
      point: 1,
      label: 'Wipe the "made-up" slide.',
      section: 'Mechanical',
    });
    expect(turner.items[2]).toMatchObject({ point: 3, section: 'Electrical / Electronics' });
    expect(turner.items.slice(3)).toEqual([
      {
        id: '4.bx',
        kind: 'reading',
        point: 4,
        metric: 'bx',
        label: 'Backlash: X',
        unit: 'mm',
        section: 'Measurements',
      },
      {
        id: '4.bz',
        kind: 'reading',
        point: 4,
        metric: 'bz',
        label: 'Backlash: Z',
        unit: 'mm',
        section: 'Measurements',
      },
    ]);
    // Every list is one Settings would accept.
    for (const type of toolkit.types)
      expect(pmChecklistSchema.safeParse(type.items).success).toBe(true);
  });

  it('reads the machines by code and form, and nothing about people or serials', () => {
    expect(toolkit.machines).toEqual([
      { code: 'TT-01', type: 'TT' },
      { code: 'GG-02', type: 'GG' },
    ]);
    expect(JSON.stringify(toolkit)).not.toMatch(/made-up-serial|Made-up Person/);
  });

  it('refuses a page that is not the tool', () => {
    expect(() => parsePmToolkit('<html></html>')).toThrow(/no REF/);
    expect(() => parsePmToolkit('REF = {"types":{}}')).toThrow(/no types or machines/);
  });
});
