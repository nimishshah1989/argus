import { describe, expect, it } from 'vitest';
import type { ManualHit } from '@uptimo/shared/manual-library';
import { shownRows } from './model.js';

// Made-up rows (2 Jan 2027): a badly read table page cut as an alarm row, and a manual's introduction to its alarm
// list, which shares only the word "alarm" with a search for one alarm.
const base: ManualHit = {
  id: 'a',
  documentId: '00000000-0000-4000-8000-000000000001',
  title: 'Troubleshooting',
  page: 20,
  kind: 'alarm',
  code: '3090',
  section: null,
  text: '| 3090 GRIPPER NOT READY (A7.2) | Cause(s): GRIPPER NOT READY Troubleshooting: 1. Check the gripper sensor 2. Press RESET |',
  by: ['words'],
  similarity: null,
  picture: true,
};
const good = base;
const garbled: ManualHit = {
  ...base,
  id: 'b',
  page: 19,
  code: '3015',
  text: '3015 T CODE NO.= 0 (A0.3) sh\ndis\nic\nne\nit\nan',
};
const intro: ManualHit = {
  ...base,
  id: 'c',
  page: 17,
  kind: 'passage',
  code: null,
  text: 'When any one of the alarm No. 3000~3999 is displayed, follow the description of the alarm message in this manual to release the alarm state.',
};
// A table page the reader could not cut into rows: loose letters, then pieces of other alarms.
const tableBits: ManualHit = {
  ...base,
  id: 'f',
  page: 19,
  kind: 'passage',
  code: null,
  text: 'sh\ndis\nic\nne\n3015\nT CODE NO.= 0 (A0.3)\n3020\nCause(s):\nTool number in machining program is smaller than "0".\nTroubleshooting:\n1. Tool number in machining program NOT "0"\n2. Press RESET key to cancel alarm',
};
const wiring: ManualHit = {
  ...base,
  id: 'd',
  page: 88,
  kind: 'passage',
  code: null,
  text: 'Gripper sensor wiring runs from the terminal block to the relay board through the cable duct.',
};

describe('rows that should not be shown', () => {
  it('hides an alarm row that reads as scattered letters and has no cause or steps', () => {
    expect(shownRows([good, garbled]).map((r) => r.hit.id)).toEqual(['a']);
  });

  it('keeps an alarm row with a cause even when its codes make few real words', () => {
    const coded: ManualHit = {
      ...base,
      id: 'e',
      text: '| 3128 PLC EXE M85 | Cause(s): PRESS "M85" X21.0=1 X21.4=0 A17.2 Troubleshooting: 1. M85 X21.0 |',
    };
    expect(shownRows([coded]).map((r) => r.hit.id)).toEqual(['e']);
  });

  it('leaves out the alarm list introduction and uncut table pieces when an alarm row is shown, but keeps other passages', () => {
    expect(shownRows([good, intro, tableBits, wiring]).map((r) => r.hit.id)).toEqual(['a', 'd']);
    expect(shownRows([intro, wiring]).map((r) => r.hit.id)).toEqual(['c', 'd']);
  });
  it('keeps a procedure passage with one heading, and lets only a shown alarm hide passages', () => {
    const procedure: ManualHit = {
      ...wiring,
      id: 'g',
      text: 'Troubleshooting: loosen the gripper bracket, set the sensor gap to 1 mm and tighten it again.',
    };
    expect(shownRows([good, procedure]).map((r) => r.hit.id)).toEqual(['a', 'g']);
    expect(shownRows([intro, wiring, good], 2).map((r) => r.hit.id)).toEqual(['c', 'd']);
  });
});
