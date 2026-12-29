import { describe, expect, it } from 'vitest';
import type { FloorLive, FloorLivePerson } from '@uptimo/shared';
import {
  barParts,
  countdown,
  exportPath,
  flagged,
  isOlder,
  lineWord,
  newestVersion,
  problemLines,
  spacedCode,
  statusWord,
  tiles,
} from './model.js';
import { hostOf, packageOf, roleChoices } from './rules-model.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${JSON.stringify(values)}` : key;

const person = (over: Partial<FloorLivePerson>): FloorLivePerson => ({
  personId: '00000000-0000-4000-8000-000000000001',
  name: 'Person A',
  cell: 'Cell 3',
  status: 'on_floor',
  since: '2026-12-29T00:34:00Z',
  lastHeard: '2026-12-29T06:12:00Z',
  battery: 64,
  charging: false,
  breakUntil: null,
  protection: [],
  shift: { code: 'A', start: '2026-12-29T00:30:00Z', end: '2026-12-29T08:30:00Z' },
  phone: null,
  ...over,
});

describe('floor phones words', () => {
  it('says a quiet phone stopped reporting at a time, in the plant zone, and never blames', () => {
    const [what, why] = problemLines(
      person({ status: 'quiet', since: '2026-12-29T06:12:00Z' }),
      { timeZone: 'Asia/Kolkata' },
      t,
    );
    expect(what).toBe('fphone.look.quiet {"time":"11:42"}');
    expect(why).toContain('"battery":"64%"');
    expect(why).toContain('fphone.notCharging');
  });

  it('counts the tiles: problems together, people with no phone from the reply', () => {
    const live = {
      counts: { quiet: 1, left_without_code: 2, on_floor: 39 },
      noPhone: 6,
    } as unknown as FloorLive;
    expect(tiles(live).map((x) => [x.id, x.value])).toEqual([
      ['look', 3],
      ['floor', 39],
      ['break', 0],
      ['area', 0],
      ['away', 0],
      ['noPhone', 6],
    ]);
  });

  it('shows minutes left on a break', () => {
    const p = person({ status: 'on_break', breakUntil: '2026-12-29T06:30:00Z' });
    expect(statusWord(p, '2026-12-29T06:24:30Z', t)).toBe(
      'fphone.status.on_break_left {"minutes":6}',
    );
  });

  it('draws the bar as shares of the shift', () => {
    const parts = barParts({
      shift: { code: 'A', start: '2026-12-29T00:00:00Z', end: '2026-12-29T08:00:00Z' },
      summary: {
        segments: [{ kind: 'floor', start: '2026-12-29T00:00:00Z', end: '2026-12-29T02:00:00Z' }],
      },
    } as never);
    expect(parts).toEqual([{ kind: 'floor', from: 0, width: 25 }]);
  });

  it('words lines without app names and flags a picture saved while blocked', () => {
    const saved = { type: 'media_saved', data: { kind: 'screenshot', mode: 'blocking' } };
    expect(lineWord(saved, t)).toContain('fphone.media.screenshot');
    expect(flagged(saved)).toBe(true);
    expect(flagged({ type: 'media_saved', data: { kind: 'photo', mode: 'phone_area' } })).toBe(
      false,
    );
    expect(lineWord({ type: 'something_new', data: {} }, (k) => k)).toBe('fphone.line.other');
  });

  it('builds the export address, the countdown and the spaced code', () => {
    expect(exportPath('2026-12-01', '2026-12-29', 'p1')).toBe(
      '/api/v1/floor/export?from=2026-12-01&to=2026-12-29&personId=p1',
    );
    expect(countdown(581_000)).toBe('9:41');
    expect(spacedCode('K7Q2M9XA4TRB')).toBe('K7Q2 M9XA 4TRB');
  });
});

describe('floor phone app versions', () => {
  it('finds the newest build and marks older ones, part by part', () => {
    const newest = newestVersion(['0.4.9', null, '0.4.10', '0.4.2']);
    expect(newest).toBe('0.4.10');
    expect(isOlder('0.4.9', newest)).toBe(true);
    expect(isOlder('0.4.10', newest)).toBe(false);
    expect(isOlder(null, newest)).toBe(false);
    expect(newestVersion([null])).toBeNull();
  });
});

describe('floor phone rules', () => {
  it('reads a Play Store link or a package name', () => {
    expect(packageOf('https://play.google.com/store/apps/details?id=com.example.attendance')).toBe(
      'com.example.attendance',
    );
    expect(packageOf('com.example.erp')).toBe('com.example.erp');
    expect(packageOf('not a package')).toBeNull();
  });

  it('reads a web address as its host', () => {
    expect(hostOf('https://erp.example.in/login')).toBe('erp.example.in');
    expect(hostOf('erp.example.in')).toBe('erp.example.in');
    expect(hostOf('nothing')).toBeNull();
  });

  it('offers built-in roles by name and plant-made roles by id', () => {
    const choices = roleChoices(
      [
        { key: 'admin', id: null, name: null, system: true },
        { key: 'hr', id: '00000000-0000-4000-8000-0000000000aa', name: 'HR', system: false },
      ],
      (k) => k,
    );
    expect(choices.map((c) => c.key)).toEqual([
      'supervisor',
      'head',
      'plant_head',
      'admin',
      '00000000-0000-4000-8000-0000000000aa',
    ]);
  });
});
