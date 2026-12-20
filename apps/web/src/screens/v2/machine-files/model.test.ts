import { describe, expect, it } from 'vitest';
import type { MachineFilesReply } from '@uptimo/shared';
import { commonWords } from '../figures/words.js';
import { filesTable, sizeOf } from './model.js';

const t = (key: string) => key;
const c = commonWords(t);
const reply = (remove: boolean): MachineFilesReply => ({
  files: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Spindle manual.pdf',
      type: 'application/pdf',
      size: 2_500_000,
      uploadedBy: 'Ravi',
      createdAt: '2026-12-20T10:00:00.000Z',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Wiring.xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: 300,
      uploadedBy: null,
      createdAt: '2026-12-19T10:00:00.000Z',
    },
  ],
  may: { add: true, remove },
});
const ctx = (asking: string | null = null) => ({
  t,
  c,
  day: (iso: string) => iso.slice(0, 10),
  asking,
});

describe('documents on a machine (review row 84)', () => {
  it('shows name, type, size, date and uploader, the name opening the file', () => {
    const table = filesTable(reply(false), ctx());
    expect(table.header.map((h) => h.label)).toEqual([
      'review.files.col.name',
      'review.files.col.type',
      'review.files.col.size',
      'review.files.col.added',
      'review.files.col.by',
      'review.files.col.save',
    ]);
    expect(table.rows.map((row) => row.map((cell) => cell.text))).toEqual([
      [
        'Spindle manual.pdf',
        'review.files.type.pdf',
        '2.4 MB',
        '2026-12-20',
        'Ravi',
        'review.files.download',
      ],
      [
        'Wiring.xlsx',
        'review.files.type.excel',
        '1 KB',
        '2026-12-19',
        'review.files.unknown',
        'review.files.download',
      ],
    ]);
    expect(table.rows[0]![0]!.action).toBe('open:00000000-0000-4000-8000-000000000001');
  });

  it('gives Remove only to a login that may, and asks once before it removes', () => {
    const asked = filesTable(reply(true), ctx('00000000-0000-4000-8000-000000000002'));
    expect(asked.rows.map((row) => row[6]!.action)).toEqual([
      'remove:00000000-0000-4000-8000-000000000001',
      'confirm:00000000-0000-4000-8000-000000000002',
    ]);
  });

  it('reads sizes as people do', () => {
    expect(sizeOf(10)).toBe('1 KB');
    expect(sizeOf(512 * 1024)).toBe('512 KB');
    expect(sizeOf(10 * 1024 * 1024)).toBe('10.0 MB');
  });
});
