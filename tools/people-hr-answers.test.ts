import { describe, expect, it } from 'vitest';
import { parseAnswers, renamedRows } from './people-hr.js';

// Invented names only (the repository is public).
describe('people:hr answers file', () => {
  it('reads accept, reject, link and name, ids as text', () => {
    const answers = parseAnswers(
      JSON.stringify({
        accept: [1234],
        reject: ['1235'],
        link: { '1235': ['Quentin V'] },
        name: { '1236': 'Zubin Kapadiya' },
      }),
    );
    expect(answers).toEqual({
      accept: ['1234'],
      reject: ['1235'],
      link: { '1235': ['Quentin V'] },
      name: { '1236': 'Zubin Kapadiya' },
    });
  });

  it('leaves every part empty when the file has none', () => {
    expect(parseAnswers('{}')).toEqual({ accept: [], reject: [], link: {}, name: {} });
  });

  it("puts the plant's spelling of a name in place of the roll's", () => {
    const roll = [
      { empId: '1236', name: 'Kapadiya Zubin', department: 'maintenance', designation: 'Fitter' },
      { empId: '1237', name: 'Yamini Joshiyar', department: 'maintenance', designation: 'Fitter' },
    ];
    expect(renamedRows(roll, { '1236': 'Zubin Kapadiya' }).map((r) => r.name)).toEqual([
      'Zubin Kapadiya',
      'Yamini Joshiyar',
    ]);
  });
});
