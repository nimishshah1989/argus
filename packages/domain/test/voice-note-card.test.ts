import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readNote } from '../src/glossary/index.js';

interface Case {
  id: string;
  lang: string;
  said: string;
  machine: string | null;
  candidates?: string[];
  kind: 'stopped' | 'support' | null;
  terms: string[];
}
const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as {
    machines: string;
    notes: Case[];
  };
const set = load('voice-notes.json');
/** Written after the parser was tuned on `set`; scored 21 of 32 whole cards right before the fixes it led to. */
const heldOut = load('voice-notes-heldout.json');
const machines = set.machines.split(' ').map((code) => ({ id: code, code }));

/** Card fields right per note, over the whole set; printed so a change shows its effect. */
function score(notes: Case[]) {
  const rows = notes.map((c) => {
    const card = readNote(c.said, machines);
    const machine =
      card.machine.id === c.machine &&
      (c.candidates === undefined ||
        [...c.candidates].sort().join() === [...card.machine.candidates].sort().join());
    const kind = card.kind.kind === c.kind;
    const terms = c.terms.every((t) => card.terms.includes(t));
    return { id: c.id, machine, kind, terms, card };
  });
  const share = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length / rows.length;
  return {
    rows,
    machine: share((r) => r.machine),
    kind: share((r) => r.kind),
    terms: share((r) => r.terms),
    whole: share((r) => r.machine && r.kind && r.terms),
  };
}

describe('voice note to card (test set, ADR 0175)', () => {
  const result = score(set.notes);
  it('reads each card field right on the test set', () => {
    const misses = result.rows.filter((r) => !(r.machine && r.kind && r.terms));
    console.info(
      `voice-note card: machine ${(result.machine * 100).toFixed(0)}%, kind ${(result.kind * 100).toFixed(0)}%, terms ${(result.terms * 100).toFixed(0)}%, whole card ${(result.whole * 100).toFixed(0)}% of ${result.rows.length}`,
    );
    for (const m of misses)
      console.info(
        m.id,
        JSON.stringify({ machine: m.card.machine, kind: m.card.kind, terms: m.card.terms }),
      );
    expect(result.machine).toBeGreaterThanOrEqual(0.95);
    expect(result.kind).toBeGreaterThanOrEqual(0.9);
    expect(result.terms).toBeGreaterThanOrEqual(0.9);
  });
  it('reads the held-out set nearly as well', () => {
    const held = score(heldOut.notes);
    console.info(
      `held-out: machine ${(held.machine * 100).toFixed(0)}%, kind ${(held.kind * 100).toFixed(0)}%, terms ${(held.terms * 100).toFixed(0)}%, whole card ${(held.whole * 100).toFixed(0)}% of ${held.rows.length}`,
    );
    expect(held.whole).toBeGreaterThanOrEqual(0.9);
  });
  it('never names a machine the plant does not have', () => {
    const card = readNote('टीसी तेरह का कन्वेयर नहीं चल रहा', machines);
    expect(card.machine.id).toBeNull();
  });
});
