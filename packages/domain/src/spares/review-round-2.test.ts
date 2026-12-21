import { describe, expect, it } from 'vitest';
import { spareKey } from './match.js';
import { spareWaitMinutes } from './waits.js';

describe('spare names typed in any composition', () => {
  it('reads the same letters as one key however they were composed', () => {
    expect(spareKey('cafe\u0301')).toBe(spareKey('café'));
  });

  it('drops the invisible joiners of Gujarati and Hindi instead of splitting the word', () => {
    expect(spareKey('क\u200d्ष')).toBe(spareKey('क्ष'));
    expect(spareKey('ક\u200c્ષ')).not.toContain(' ');
  });
});

describe('a vendor wait is the vendor’s', () => {
  const at = (time: string) => `2026-12-01T${time}:00.000Z`;
  const FROM = '2026-12-01T00:00:00.000Z';
  const TO = '2026-12-02T00:00:00.000Z';

  it('leaves out a wait recorded as a vendor wait, even when its reason says spare', () => {
    const minutes = spareWaitMinutes(
      [
        { ticketId: 't1', type: 'pause', at: at('10:00'), reason: 'spare', isVendor: true },
        { ticketId: 't1', type: 'resume', at: at('11:00'), reason: null },
        { ticketId: 't2', type: 'pause', at: at('10:00'), reason: 'spare', isVendor: false },
        { ticketId: 't2', type: 'resume', at: at('10:30'), reason: null },
      ],
      FROM,
      TO,
    );
    expect([...minutes]).toEqual([['t2', 30]]);
  });

  it('leaves out a reason the plant’s list flags as vendor, unless the pause says otherwise', () => {
    const events = [
      { ticketId: 't1', type: 'pause', at: at('10:00'), reason: 'R7' },
      { ticketId: 't1', type: 'resume', at: at('10:20'), reason: null },
    ];
    const list = () => ({ label: 'Spare part from vendor', isVendor: true });
    expect(spareWaitMinutes(events, FROM, TO, list).size).toBe(0);
    expect(spareWaitMinutes(events, FROM, TO, () => 'Spare part').get('t1')).toBe(20);
  });
});
