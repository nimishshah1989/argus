import { describe, expect, it } from 'vitest';
import type { ManualHit, ManualSearchReply } from '@uptimo/shared/manual-library';
import type { ManualAnswerReply } from '@uptimo/shared/manuals';
import { englishOf, alarmParts, plainPassage } from '@uptimo/shared/manual-text';
import {
  blockState,
  nearPages,
  pageHref,
  shownRows,
  strongMatch,
  withoutRepeats,
} from './model.js';
import { fitsModels, readingState } from './settings-model.js';
import { pairsToWords, wordsToPairs } from './words-model.js';

const hit = (similarity: number | null, id = crypto.randomUUID()): ManualHit => ({
  id,
  documentId: '00000000-0000-4000-8000-000000000001',
  title: 'Troubleshooting',
  page: 12,
  kind: 'passage',
  code: null,
  section: null,
  text: 'Made-up passage about a pallet clamp.',
  by: similarity === null ? ['words'] : ['meaning'],
  similarity,
  picture: true,
});
const search = (found: boolean, hits: ManualHit[], manuals = 1): ManualSearchReply => ({
  found,
  manuals,
  meaning: true,
  hits,
});

describe('the "From the manual" block', () => {
  it('says so when the machine has no manual', () => {
    expect(blockState(search(false, [], 0), null).kind).toBe('no-manual');
  });

  it('offers no pages for an unrelated question, only near ones', () => {
    const far = blockState(search(false, [hit(0.35), hit(0.3)]), null);
    expect(far).toEqual({ kind: 'not-found', near: [] });
    const near = blockState(search(false, [hit(0.44), hit(0.2)]), null);
    expect(near.kind === 'not-found' && near.near.length).toBe(1);
  });

  it('shows the passages while no answer is asked, and "writing" while one is pending', () => {
    const s = search(true, [hit(0.7)]);
    expect(blockState(s, null).kind).toBe('passages');
    const pending = { state: 'pending' } as ManualAnswerReply;
    expect(blockState(s, pending).kind).toBe('writing');
  });

  it('puts a written answer first when it has steps', () => {
    const s = search(true, [hit(0.7)]);
    const answer = {
      state: 'ready',
      answer: {
        found: true,
        sample: false,
        safety: [],
        steps: [{ text: 'Check the clamp switch.', documentId: s.hits[0]!.documentId, page: 12 }],
      },
    } as unknown as ManualAnswerReply;
    expect(blockState(s, answer).kind).toBe('answer');
  });

  it('keeps near pages to three at most', () => {
    expect(nearPages([hit(0.9), hit(0.8), hit(0.7), hit(0.6)])).toHaveLength(3);
    expect(nearPages([hit(null)])).toHaveLength(0);
  });

  it('links a page to the viewer', () => {
    expect(pageHref('abc', 4)).toBe('/desk/manual/abc/4');
  });
});

describe('manuals in Settings', () => {
  const manual = (models: string[], extra: object = {}) =>
    ({ models, replaced: false, status: 'ready', pages: 10, pagesRead: 10, ...extra }) as never;

  it('lists a manual on a type when a machine model matches however it is written', () => {
    expect(fitsModels(manual(['FMH500']), ['FMH500'])).toBe(true);
    expect(fitsModels(manual(['FMH 630']), ['FMH500'])).toBe(false);
    expect(fitsModels(manual(['FMH500'], { replaced: true }), ['FMH500'])).toBe(false);
  });

  it('shows how far a reading has got', () => {
    expect(readingState(manual([], { status: 'reading', pagesRead: 3 }))).toEqual({
      key: 'manual.set.progress',
      values: { read: 3, pages: 10 },
    });
    expect(readingState(manual([], { status: 'reading', pagesRead: 0 })).key).toBe(
      'manual.set.starting',
    );
    expect(readingState(manual([], { status: 'failed' })).key).toBe('manual.set.failed');
  });

  it('keeps only whole word pairs', () => {
    const pairs = wordsToPairs({ 'knife arm': 'ATC arm' });
    expect(pairs).toEqual([{ manual: 'knife arm', ours: 'ATC arm' }]);
    expect(
      pairsToWords([...pairs, { manual: 'x', ours: 'pallet' }, { manual: '', ours: '' }]),
    ).toEqual({
      'knife arm': 'ATC arm',
    });
  });
});

describe('a passage as a mechanic reads it', () => {
  it('keeps the English half of a bilingual row and says a repeated cell once', () => {
    expect(englishOf('Made-up list | Made-up list | 夾緊失敗 Clamp switch off')).toBe(
      'Made-up list\nClamp switch off',
    );
  });

  it('drops heading marks and lines left empty', () => {
    expect(englishOf('說明\n## 一覽表\n| Made-up alarm list')).toBe('Made-up alarm list');
  });

  it('keeps a passage with no English as it was read', () => {
    expect(englishOf('檢查夾緊開關')).toBe('檢查夾緊開關');
  });
});

describe('an alarm row', () => {
  const row =
    '2105 PALLET CLAMP FAULT (B1.2) | 發生原因： 夾緊。 (X9.1≠1) Cause(s): Clamp switch off (X9.1≠1)° 處理方式： 1. 檢查 2. 按"Reset"鍵 Troubleshooting: 1.Check if\' clamp switch" or its wires damaged 2.Press"RESET"key to cancel alarm';

  it('reads as a title, the cause and numbered steps, without scan marks or leftover numbering', () => {
    expect(alarmParts(row)).toEqual({
      code: '2105',
      title: 'Pallet clamp fault',
      cause: 'Clamp switch off (X9.1≠1)',
      steps: ['Check if clamp switch or its wires damaged', 'Press "RESET" key to cancel alarm'],
    });
  });

  it('never changes a code or a number', () => {
    const text = plainPassage(row);
    expect(text).toContain('Alarm 2105');
    expect(text).toContain('X9.1≠1');
  });

  it('gives its title alone when its parts cannot be found', () => {
    expect(alarmParts('2110 SPARE (A4.3) | Cause(s): Troubleshooting:')).toEqual({
      code: '2110',
      title: 'Spare',
      cause: null,
      steps: [],
    });
  });
});

describe('the manual rows shown', () => {
  const alarmHit = (code: string, text: string): ManualHit => ({
    ...hit(0.6),
    kind: 'alarm',
    code,
    text,
  });

  it('are three at most, with a badly read passage left out', () => {
    const garble = { ...hit(0.7), text: 'T.S. IVEL F0 ,; 1: | 2: X. 4 ~ ; Q' };
    const rows = [1, 2, 3, 4].map((n) =>
      alarmHit(`210${n}`, `210${n} PALLET FAULT ${n} (A1.${n}) | Cause(s): Made-up cause`),
    );
    const shown = shownRows([garble, ...rows]);
    expect(shown).toHaveLength(3);
    expect(shown.every((r) => r.kind === 'alarm')).toBe(true);
  });

  it('on a breakdown, show only a row that matches it well', () => {
    const tank = alarmHit('1201', '1201 COOLANT TANK HIGH LEVEL (A5.0) | Cause(s): Made-up cause');
    const clamp = alarmHit('2105', '2105 PALLET CLAMP FAULT (A4.2) | Cause(s): Made-up cause');
    expect(strongMatch('Coolant pump not delivering', [], [tank])).toBeNull();
    expect(strongMatch('Pallet clamp alarm again', [], [tank, clamp])?.hit.id).toBe(clamp.id);
    expect(strongMatch('Alarm on machine', [tank], [clamp])?.hit.id).toBe(tank.id);
  });
});

describe('the rows listed', () => {
  it('drop a passage whose page already has its alarm row listed', () => {
    const alarm = { ...hit(0.8), kind: 'alarm' as const, code: '2105' };
    const same = hit(0.7);
    const other = { ...hit(0.6), page: 13 };
    expect(withoutRepeats([alarm, same, other]).map((h) => h.id)).toEqual([alarm.id, other.id]);
  });
});
