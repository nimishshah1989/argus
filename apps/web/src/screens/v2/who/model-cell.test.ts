// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { whoChoices } from './model.js';

describe('S19 who is using this phone: a cell phone (ADR 0251)', () => {
  it("lists the phone's cell first, each part by name", () => {
    const people = [
      { id: 'p1', name: 'Asha', inCell: false },
      { id: 'p2', name: 'Ravi', inCell: true },
      { id: 'p3', name: 'Neelo', inCell: true },
      { id: 'p4', name: 'Bina', inCell: false },
    ];
    expect(whoChoices(people).map((p) => p.id)).toEqual(['p3', 'p2', 'p1', 'p4']);
  });
});
