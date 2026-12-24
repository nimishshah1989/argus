import { describe, expect, it } from 'vitest';
import { ACTIONS, FAULTS, ITEMS, SYSTEMS } from './catalogue.js';
import { readFault } from './read.js';

const codes = (problem: string, action: string, turning?: boolean) => {
  const read = readFault(problem, action, turning === undefined ? {} : { turning });
  return [
    read.system?.code ?? null,
    read.item?.code ?? null,
    read.fault?.code ?? null,
    read.action?.code ?? null,
  ];
};

describe('readFault', () => {
  it('reads where, which part, what went wrong and what was done', () => {
    expect(codes('Air leakage near the ATC', 'Changed the 8 mm pipe')).toEqual([
      'ATC',
      'PIPE',
      'LEAK',
      'REPLACE',
    ]);
    expect(codes('Coolant pressure low', 'Cleaned the coolant filter')).toEqual([
      'COO',
      'FILTER',
      'LOWP',
      'CLEAN',
    ]);
    expect(codes('4th axis clamp problem', 'Solenoid coil replaced')).toEqual([
      'RT',
      'VALVE',
      'STUCK',
      'REPLACE',
    ]);
  });

  it("folds the floor's spellings and Gujarati words through the glossary", () => {
    expect(codes('coolent lekage', 'pipe badli')).toEqual(['COO', 'PIPE', 'LEAK', 'REPLACE']);
    expect(codes('spindal bering avaj', '')).toEqual(['SPN', 'BEARING', 'NOISE', null]);
  });

  it('takes a telling fault from the action when the problem only says "problem" or "alarm"', () => {
    expect(codes('Conveyor problem', 'Scrap jammed in the chain, cleared it')[2]).toBe('STUCK');
    expect(codes('Emergency stop alarm', 'Cable found broken, joined it')[2]).toBe('BROKEN');
    expect(codes('Fan alarm', 'Cleaned the fan')[2]).toBe('NOWORK');
  });

  it('leaves a field blank when the words do not say', () => {
    expect(codes('Machine stopped', 'Restarted, found ok')).toEqual([
      null,
      null,
      'NOWORK',
      'RESET',
    ]);
    expect(readFault('', null)).toEqual({ system: null, item: null, fault: null, action: null });
  });

  it('names planned maintenance and codes nothing else on it', () => {
    expect(codes('PM', 'All points checked, geometry set')).toEqual([null, null, 'PM', null]);
  });

  it('reads a bare clamp fault as the chuck on a turning machine and the tool clamp on a machining centre', () => {
    expect(codes('Clamp declamp not working', 'Checked', true)[0]).toBe('CHK');
    expect(codes('Clamp declamp not working', 'Checked', false)[0]).toBe('ATC');
    expect(codes('Clamp declamp not working', 'Checked')[0]).toBeNull();
  });

  it('does not take a short code word from inside a longer word', () => {
    expect(codes('Armature hum', '')[0]).toBeNull();
  });

  it('says which word it read each code from, so a person can see why', () => {
    const read = readFault('ATC arm stuck', 'Proximity sensor set');
    expect(read.system).toEqual({ code: 'ATC', word: 'atc', from: 'problem', sure: true });
    expect(read.item).toEqual({ code: 'SENSOR', word: 'proximity', from: 'action', sure: true });
  });

  it('is sure only when one code is named plainly, so old records keep only what is clear', () => {
    const sure = (problem: string, action: string) => {
      const read = readFault(problem, action);
      return [read.system?.sure, read.item?.sure, read.fault?.sure];
    };
    // Plain words, one code each: sure.
    expect(sure('Coolant leakage', 'Changed the coolant pipe')).toEqual([true, true, true]);
    // Two places named in the problem, or a loose word ("display", "clamp"): only a suggestion.
    expect(sure('ATC and APC not ready', '')[0]).toBe(false);
    expect(sure('Display not on', 'Replaced relay')[0]).toBe(false);
    expect(sure('Rotary clamp declamp', '')[2]).toBe(false);
    // Read only from the action, or a bare "not working": a suggestion for the technician to confirm.
    expect(sure('Machine stopped', 'Spindle belt changed')[0]).toBe(false);
    expect(sure('Conveyor not working', '')[2]).toBe(false);
  });

  it('lists each code under one label, though a code may appear twice to let some words win early', () => {
    for (const list of [SYSTEMS, ITEMS, FAULTS, ACTIONS]) {
      const labels = new Map<string, Set<string>>();
      for (const { code, label } of list)
        labels.set(code, (labels.get(code) ?? new Set()).add(label));
      for (const names of labels.values()) expect(names.size).toBe(1);
    }
  });
});
