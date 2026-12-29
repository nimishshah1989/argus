import { describe, expect, it } from 'vitest';
import type { AssetRegisterReply, ServiceTypeReply } from '@uptimo/shared';
import {
  contractOf,
  draftEnd,
  draftOfLine,
  draftReady,
  newDraft,
  renewDraft,
  serviceCounts,
  servicesLead,
  typesOfGroup,
} from './model.js';
import { serviceNudge } from './NudgeService.js';

/** Settings > Services and the machine page card as pure rules (ADR 0343). Invented data. */

const line = (id: string, over: Partial<AssetRegisterReply> = {}): AssetRegisterReply => ({
  id,
  kind: 'amc',
  machineId: 'm1',
  vendor: null,
  reference: null,
  startsOn: '2026-01-01',
  endsOn: '2026-12-31',
  dueOn: null,
  leadDays: 15,
  ownerPersonId: null,
  notes: null,
  serviceTypeId: 't1',
  months: 12,
  contractId: null,
  notRenewing: false,
  active: true,
  ...over,
});

const type = (id: string, over: Partial<ServiceTypeReply> = {}): ServiceTypeReply => ({
  id,
  kind: 'amc',
  name: 'AMC (Comprehensive)',
  form: null,
  months: null,
  active: true,
  ...over,
});

describe('the Services strip', () => {
  it('counts lines, machines, lines inside their reminder and expired lines', () => {
    const lead = servicesLead(
      [
        line('soon', { endsOn: '2027-01-05' }),
        line('far', { endsOn: '2027-06-01', machineId: 'm2' }),
        line('late', { kind: 'legal', endsOn: null, dueOn: '2026-12-20' }),
        line('quiet', { endsOn: '2026-12-01', notRenewing: true }),
      ],
      '2026-12-29',
    );
    expect(lead).toEqual({ lines: 4, machines: 2, soon: 1, late: 1 });
  });
});

describe('the kinds', () => {
  it('counts lines per heading and machines per type, warranty under AMC', () => {
    const counts = serviceCounts([
      line('a'),
      line('b', { kind: 'warranty', machineId: 'm2' }),
      line('c', { machineId: 'm2' }),
      line('d', { kind: 'calibration', serviceTypeId: 't2' }),
    ]);
    expect(counts.groups).toEqual({ amc: 3, legal: 0, calibration: 1 });
    expect(counts.machinesOfType.get('t1')).toBe(2);
  });

  it('lists a heading’s types with the switched-off ones last', () => {
    const types = [type('off', { active: false }), type('on'), type('test', { kind: 'legal' })];
    expect(typesOfGroup(types, 'amc').map((t) => t.id)).toEqual(['on', 'off']);
  });
});

describe('the line form', () => {
  it('works out a contract’s end and a test’s next due day', () => {
    const draft = { ...newDraft('m1', '2026-01-01'), months: '12' };
    expect(draftEnd(draft, 'amc')).toBe('2026-12-31');
    expect(draftEnd(draft, 'legal')).toBe('2027-01-01');
    expect(draftEnd({ ...draft, months: '' }, 'amc')).toBeNull();
  });

  it('needs a type, a start, whole months and a machine before it saves', () => {
    const draft = newDraft('m1', '2026-01-01');
    expect(draftReady(draft)).toBe(false);
    expect(draftReady({ ...draft, serviceTypeId: 't1' })).toBe(true);
    expect(draftReady({ ...draft, serviceTypeId: 't1', months: '1.5' })).toBe(false);
    expect(draftReady({ ...draft, serviceTypeId: 't1', machineIds: [] })).toBe(false);
  });

  it('renews a contract from the day after it ends, and records a test as done today', () => {
    const amc = line('a');
    const d = draftOfLine(amc, type('t1'), ['m1']);
    expect(renewDraft(d, amc, '2026-12-29').startsOn).toBe('2027-01-01');
    const test = line('t', { kind: 'legal', endsOn: null, dueOn: '2027-03-05' });
    expect(renewDraft(draftOfLine(test, undefined, ['m1']), test, '2026-12-29').startsOn).toBe(
      '2026-12-29',
    );
  });

  it('finds the machines on one contract, this line first', () => {
    const rows = [
      line('a', { contractId: 'c' }),
      line('b', { contractId: 'c', machineId: 'm2' }),
      line('x'),
    ];
    expect(contractOf(rows[1]!, rows).map((l) => l.id)).toEqual(['b', 'a']);
    expect(contractOf(rows[2]!, rows).map((l) => l.id)).toEqual(['x']);
  });
});

describe('the Action Center nudge', () => {
  it('reads the line from an AMC or legal nudge key, and nothing from any other', () => {
    expect(serviceNudge('amc|line-1|2026-12-31')).toEqual({ line: 'line-1', amc: true });
    expect(serviceNudge('legal|line-2|2027-03-05')).toEqual({ line: 'line-2', amc: false });
    expect(serviceNudge('freq|M-1')).toBeNull();
  });
});
