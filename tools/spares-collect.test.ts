import { describe, expect, it } from 'vitest';
import { parseArgs, resultLine } from './spares-collect.js';

describe('spares:collect', () => {
  it('needs a tenant and takes only its own flags', () => {
    expect(parseArgs(['--tenant', 'cosmos'])).toEqual({
      tenant: 'cosmos',
      apply: false,
      allowRemote: false,
      productionConfirm: false,
    });
    expect(parseArgs(['--apply', '--tenant', 'cosmos', '--allow-remote']).apply).toBe(true);
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(['--tenant', '--apply'])).toThrow(/usage/);
    expect(() => parseArgs(['--tenant', 'cosmos', 'export.xlsx'])).toThrow(/unknown argument/);
  });

  it('prints counts only, and says plainly whether anything was written', () => {
    const result = { spellings: 217, known: 12, added: 205 };
    expect(resultLine(result, false)).toBe(
      'DRY RUN: 217 spellings in the reports; 12 already belong to a spare or wait in the queue; 205 to add. Nothing was written; run again with --apply.',
    );
    expect(resultLine(result, true)).toMatch(/^APPLIED: .*205 added to the queue/);
  });
});
