import { describe, expect, it } from 'vitest';
import { readSheet, type PageText } from '../src/capacity/index.js';

/**
 * ADR 0280: reading a maker's sheet from where its text sits. The layouts copy real catalogue pages (a one-model spec
 * box with a paragraph beside it, and a table of several models), with made-up model names and values.
 */

const at = (text: string, x: number, y: number, width = text.length * 5): PageText => ({
  text,
  x,
  y,
  width,
});

/** One model's spec box: Title | Description | Unit | model, a title above that only names the model, prose to the left. */
const ONE_MODEL: PageText[] = [
  at('QX 500', 54, 768, 82),
  at('QX500 is built for long runs with', 82, 327, 160),
  at('TITLE', 315, 325, 18),
  at('DESCRIPTION', 380, 325, 44),
  at('UNIT', 462, 325, 16),
  at('QX 500', 509, 325, 23),
  at('X Axis', 355, 312, 19),
  at('mm', 464, 312, 12),
  at('800', 515, 312, 13),
  at('Travel', 314, 298, 19),
  at('Y Axis', 355, 298, 19),
  at('mm', 464, 298, 12),
  at('800', 515, 298, 13),
  at('Z Axis', 355, 284, 19),
  at('mm', 464, 284, 12),
  at('850', 515, 284, 12),
  at('terials.', 82, 270, 25),
  at('Pallet Size', 355, 270, 33),
  at('mm', 464, 270, 12),
  at('500 x 630', 505, 270, 31),
  at('Max. Weight on Pallet', 355, 257, 68),
  at('kg', 466, 257, 7),
  at('500', 515, 257, 12),
  at('Pallet Indexing Time', 355, 243, 64),
  at('Sec', 464, 243, 12),
  at('12', 517, 243, 7),
  at('Max. Spindle Speed', 355, 229, 62),
  at('Rpm', 462, 229, 14),
  at('6000', 512, 229, 17),
  at('Spindle Bore Taper', 355, 215, 59),
  at('-', 468, 215, 3),
  at('BBT 50', 510, 215, 22),
  at('Motor Power (S1 / S2 / S3)', 355, 202, 80),
  at('kW', 465, 202, 9),
  at('22/30/37', 507, 202, 28),
  at('No. of Tools', 355, 166, 37),
  at('nos.', 463, 166, 13),
  at('60', 517, 166, 8),
  at('Max. Tool Length', 355, 152, 53),
  at('mm', 464, 152, 12),
  at('500', 515, 152, 12),
  at('Rapid Traverse Rate (X/Y/Z)', 355, 125, 86),
  at('m/min', 459, 125, 20),
  at('48/48/48', 506, 125, 29),
];
/** A later page's cutting test, whose "Spindle speed" must not replace the spec's. */
const CUTTING: PageText[] = [
  at('Parameter', 45, 138, 38),
  at('Unit', 113, 138, 15),
  at('QX 500', 148, 138, 25),
  at('Spindle speed', 45, 110, 52),
  at('rpm', 114, 110, 14),
  at('637', 155, 110, 12),
];

/** A table of several models; options after "|". */
const TABLE: PageText[] = [
  at('Specifications', 60, 700, 60),
  at('Unit', 230, 700, 20),
  at('MV-700', 270, 700, 30),
  at('MV-700/G', 330, 700, 36),
  at('MV-1160', 400, 700, 34),
  at('X-axis Travel', 40, 680, 60),
  at('mm', 232, 680, 12),
  at('700', 278, 680, 14),
  at('700', 340, 680, 14),
  at('1100', 408, 680, 18),
  at('Y-axis Travel', 40, 660, 60),
  at('mm', 232, 660, 12),
  at('450', 278, 660, 14),
  at('450', 340, 660, 14),
  at('650', 410, 660, 14),
  at('Spindle Nose to Table Surface', 40, 640, 120),
  at('mm', 232, 640, 12),
  at('100-600', 272, 640, 28),
  at('100-600', 334, 640, 28),
  at('150-750 |', 392, 640, 34),
  at('100-700', 428, 640, 28),
  at('Table Size', 40, 620, 40),
  at('mm', 232, 620, 12),
  at('800×450', 270, 620, 32),
  at('800×450', 332, 620, 32),
  at('1250×600', 398, 620, 36),
  at('Maximum Table Load', 40, 600, 80),
  at('kg', 232, 600, 10),
  at('400', 278, 600, 14),
  at('400', 340, 600, 14),
  at('1,000', 406, 600, 20),
  at('Spindle Taper', 40, 580, 50),
  at('-', 234, 580, 3),
  at('BBT 40', 272, 580, 26),
  at('BBT 40', 334, 580, 26),
  at('BBT 40 | BT 50', 392, 580, 50),
  at('Rapid Traverse Rate (OPT)', 40, 560, 100),
  at('m/min', 230, 560, 20),
  at('36', 280, 560, 10),
  at('36', 342, 560, 10),
  at('30', 412, 560, 10),
];

const values = (pages: PageText[][], name: string) =>
  Object.fromEntries(readSheet(pages, name).proposals.map((p) => [p.key, p.value]));

describe('reading a spec sheet', () => {
  it('reads a one-model box under its own column, not the title or the prose', () => {
    expect(values([ONE_MODEL, CUTTING], 'QX-500')).toEqual({
      xTravel: 800,
      yTravel: 800,
      zTravel: 850,
      tableLength: 630,
      tableWidth: 500,
      tableLoad: 500,
      spindleSpeed: 6000,
      spindleTaper: 'BBT 50',
      spindlePower: 22,
      toolCount: 60,
      toolLength: 500,
    });
  });

  it('keeps the page and the sheet’s own words for each value', () => {
    const x = readSheet([ONE_MODEL], 'qx500').proposals.find((p) => p.key === 'xTravel');
    expect(x).toEqual({ key: 'xTravel', value: 800, page: 1, line: 'X Axis mm 800' });
  });

  it('reads one model’s column of a table, the standard value before an option', () => {
    expect(values([TABLE], 'MV 1160')).toEqual({
      xTravel: 1100,
      yTravel: 650,
      spindleToTable: 750,
      tableLength: 1250,
      tableWidth: 600,
      tableLoad: 1000,
      spindleTaper: 'BBT 40',
    });
    expect(values([TABLE], 'MV-700').tableLoad).toBe(400);
    expect(values([TABLE], 'MV-700/G').xTravel).toBe(700);
  });

  it('says why nothing was read: a scan, or a sheet that never names the model', () => {
    expect(readSheet([[], []], 'MV-1160').problem).toBe('scan');
    expect(readSheet([TABLE], 'MV-1680')).toEqual({ proposals: [], problem: 'modelNotFound' });
  });
});
