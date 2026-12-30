import { describe, expect, it } from 'vitest';
import { floorDetailText, floorNow, shiftSummary, type LogLine } from '../src/floor/index.js';

const t = (hhmm: string) => new Date(`2026-12-29T${hhmm}:00Z`);
const line = (type: string, at: string, data: Record<string, unknown> = {}): LogLine => ({
  type,
  at: t(at),
  data,
  source: 'phone',
});
const shift = { code: 'A', start: t('06:00'), end: t('14:00') };
const phone = (seen: string, battery = 64, charging = false) => ({
  lastSeenAt: t(seen),
  lastBattery: battery,
  lastCharging: charging,
});
const base = { shift, quietMinutes: 15 };

describe('floorNow', () => {
  it('no linked phone', () => {
    expect(floorNow({ ...base, now: t('08:00'), phone: null, lines: [] }).status).toBe('no_phone');
  });

  it('waits 15 minutes after the shift start before "not started"', () => {
    const p = { lastSeenAt: null, lastBattery: null, lastCharging: null };
    expect(floorNow({ ...base, now: t('06:10'), phone: p, lines: [] }).status).toBe('waiting');
    expect(floorNow({ ...base, now: t('06:20'), phone: p, lines: [] }).status).toBe('not_started');
  });

  it('on the floor, on break with its end, back on the floor once the break runs out', () => {
    const lines = [
      line('shift_started', '06:02', { how: 'entry_code' }),
      line('break_started', '08:30', { minutes: 10 }),
    ];
    expect(floorNow({ ...base, now: t('08:35'), phone: phone('08:34'), lines })).toMatchObject({
      status: 'on_break',
      detail: { breakUntil: t('08:40') },
    });
    expect(floorNow({ ...base, now: t('08:45'), phone: phone('08:44'), lines })).toMatchObject({
      status: 'on_floor',
      since: t('08:40'),
    });
  });

  it('a silent phone is "reports late", then "stopped reporting" since it was last heard', () => {
    const lines = [line('shift_started', '06:02')];
    expect(floorNow({ ...base, now: t('11:53'), phone: phone('11:42'), lines }).status).toBe(
      'delayed',
    );
    expect(floorNow({ ...base, now: t('11:58'), phone: phone('11:42'), lines })).toMatchObject({
      status: 'quiet',
      since: t('11:42'),
      detail: { battery: 64 },
    });
    // A plant that sets a short quiet rule (5 min) sees it after 5 min, not after the 10-min "reports late" mark.
    expect(
      floorNow({ ...base, quietMinutes: 5, now: t('11:49'), phone: phone('11:42'), lines }).status,
    ).toBe('quiet');
  });

  it('a flat or announced switch-off is "switched off", never "stopped reporting"', () => {
    const lines = [line('shift_started', '06:02')];
    expect(floorNow({ ...base, now: t('11:58'), phone: phone('11:20', 3), lines }).status).toBe(
      'switched_off',
    );
    const off = [...lines, line('switching_off', '11:20', { battery: 40 })];
    expect(
      floorNow({ ...base, now: t('11:58'), phone: phone('11:20', 40), lines: off }).status,
    ).toBe('switched_off');
    // low but not flat: stays "reports late" rather than accusing
    expect(floorNow({ ...base, now: t('11:58'), phone: phone('11:20', 12), lines }).status).toBe(
      'delayed',
    );
  });

  it('left without the exit code, protection off, checked out', () => {
    const started = [line('shift_started', '06:02')];
    expect(
      floorNow({
        ...base,
        now: t('11:30'),
        phone: phone('11:29'),
        lines: [...started, line('exited_without_code', '11:20')],
      }),
    ).toMatchObject({ status: 'left_without_code', since: t('11:20') });
    expect(
      floorNow({
        ...base,
        now: t('10:30'),
        phone: phone('10:29'),
        lines: [...started, line('protection_off', '10:05', { what: 'overlay' })],
      }),
    ).toMatchObject({
      status: 'protection_off',
      since: t('10:05'),
      detail: { protection: ['overlay'] },
    });
    expect(
      floorNow({
        ...base,
        now: t('10:30'),
        phone: phone('10:29'),
        lines: [
          ...started,
          line('protection_off', '10:05', { what: 'overlay' }),
          line('protection_on', '10:10', { what: 'overlay' }),
        ],
      }).status,
    ).toBe('on_floor');
    // An app that keeps crashing protects nothing: its failed check is a live problem until a check passes.
    const crashing = [
      ...started,
      line('phone_check', '10:05', { passed: false, failed: ['crash_loop'] }),
    ];
    expect(
      floorNow({ ...base, now: t('10:30'), phone: phone('10:29'), lines: crashing }),
    ).toMatchObject({
      status: 'protection_off',
      since: t('10:05'),
      detail: { protection: ['crash_loop'] },
    });
    expect(
      floorNow({
        ...base,
        now: t('10:30'),
        phone: phone('10:29'),
        lines: [...crashing, line('phone_check', '10:12', { passed: true })],
      }).status,
    ).toBe('on_floor');
    // The full check runs only at shift start, so 10 minutes of normal reports with no new crash also clear it.
    const recovered = (beat: string) =>
      floorNow({
        ...base,
        now: t('10:30'),
        phone: phone('10:29'),
        lines: [
          ...crashing,
          line('app_was_off', '10:06', { reason: 'crash', seconds: 20 }),
          line('heartbeat', beat, { battery: 80 }),
        ],
      }).status;
    expect(recovered('10:12')).toBe('protection_off');
    expect(recovered('10:16')).toBe('on_floor');
    expect(
      floorNow({
        ...base,
        now: t('14:05'),
        phone: phone('14:01'),
        lines: [...started, line('checked_out', '14:01')],
      }).status,
    ).toBe('checked_out');
  });

  it('not at work today, tapped before the shift', () => {
    const lines = [line('not_at_work_today', '05:40')];
    expect(floorNow({ ...base, now: t('07:00'), phone: phone('05:40'), lines }).status).toBe(
      'not_at_work',
    );
  });

  it('with no roster, a shift started on the phone counts for 12 hours', () => {
    const lines = [line('shift_started', '20:00')];
    expect(
      floorNow({ ...base, shift: null, now: t('21:00'), phone: phone('20:59'), lines }).status,
    ).toBe('on_floor');
  });
});

describe('shiftSummary', () => {
  it('tells breaks, phone area, quiet gaps and the bar', () => {
    const lines = [
      line('shift_started', '06:02', { how: 'entry_code' }),
      line('heartbeat', '06:30'),
      line('break_started', '08:30', { minutes: 10 }),
      line('break_ended', '08:41', { how: 'entry_code' }),
      line('phone_area_entered', '09:55'),
      line('phone_area_left', '10:12'),
      line('heartbeat', '11:42'),
      line('heartbeat', '12:05'),
      line('checked_out', '14:00', { how: 'exit_code' }),
    ];
    const s = shiftSummary(shift, lines, t('15:00'), 120);
    expect(s).toMatchObject({
      startedAt: t('06:02'),
      startedHow: 'entry_code',
      endedHow: 'exit_code',
      breaks: 1,
      // the phone's 10-minute break ran out at 08:40, before the code at 08:41
      breakMinutes: 10,
      phoneAreaVisits: 1,
      phoneAreaMinutes: 17,
      leftWithoutCode: false,
    });
    // with a 120-minute threshold none of the gaps counts
    expect(s.quietGaps).toBe(0);
    expect(s.segments[0]).toMatchObject({ kind: 'off', start: t('06:00'), end: t('06:02') });
    // with 15 minutes every gap but 08:30-08:41 counts: 28 + 120 + 74 + 17 + 90 + 23 + 115
    const q = shiftSummary(shift, lines, t('15:00'), 15);
    expect(q.quietGaps).toBe(7);
    expect(q.quietMinutes).toBe(467);
    expect(q.phoneAreaMinutes).toBe(0);
  });

  it('a break the phone never closed ends on its own clock', () => {
    const lines = [
      line('shift_started', '06:00'),
      line('break_started', '08:30', { minutes: 10 }),
      line('heartbeat', '08:50'),
    ];
    const s = shiftSummary(shift, lines, t('09:00'), 60);
    expect(s.breakMinutes).toBe(10);
  });
});

describe('plant time', () => {
  it('turns a Kolkata shift into UTC, crossing midnight', async () => {
    const { shiftOn, plantDay, pickShift } = await import('../src/floor/index.js');
    const a = shiftOn(
      '2026-12-29',
      { code: 'A', startsAt: '06:00', endsAt: '14:00' },
      'Asia/Kolkata',
    );
    expect(a.start.toISOString()).toBe('2026-12-29T00:30:00.000Z');
    expect(a.end.toISOString()).toBe('2026-12-29T08:30:00.000Z');
    const c = shiftOn(
      '2026-12-29',
      { code: 'C', startsAt: '22:00', endsAt: '06:00' },
      'Asia/Kolkata',
    );
    expect(c.end.toISOString()).toBe('2026-12-30T00:30:00.000Z');
    expect(plantDay(new Date('2026-12-29T20:00:00Z'), 'Asia/Kolkata')).toBe('2026-12-30');
    const picked = pickShift([a, c], new Date('2026-12-29T05:00:00Z'));
    expect(picked.current?.code).toBe('A');
    expect(picked.next?.code).toBe('C');
  });
});

describe('log details in words', () => {
  const clock = (at: Date) => at.toISOString().slice(11, 16);
  it('reads like a sentence, with plant times and no field names', () => {
    expect(floorDetailText({ reason: 'crash', seconds: 49 }, clock)).toBe(
      'why: app crashed, for: 49 s',
    );
    expect(floorDetailText({ reason: 'user_requested', seconds: 509 }, clock)).toBe(
      'why: stopped from phone settings, for: 8 min 29 s',
    );
    expect(
      floorDetailText(
        { told: 2, since: '2026-12-30T04:39:34.000Z', status: 'left_without_code' },
        clock,
      ),
    ).toBe('people told: 2, since: 04:39, problem: left without the exit code');
    expect(floorDetailText({ byPersonId: 'x', installs: 1, kind: 'picture' }, clock)).toBe(
      'what: picture',
    );
  });
});
