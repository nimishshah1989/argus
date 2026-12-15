import { workFlowMonth, type FlowInput, type FlowTicket } from '@uptimo/domain/workflow';
import type { WorkFlowReply } from './model.js';

/**
 * A made-up plant month for tests and the gallery: three people with letters for names, four breakdowns, one planned
 * job and one paused job, run through the real `workFlowMonth`, so the sample has exactly the server's shape.
 */
const ticket = (over: Partial<FlowTicket> & Pick<FlowTicket, 'id' | 'ref'>): FlowTicket => ({
  kind: 'stopped',
  status: 'closed',
  live: true,
  planned: false,
  machineId: `m-${over.id}`,
  place: 'CNC-01',
  category: 'Electrical',
  reportedAt: '2026-11-03T04:00:00Z',
  closedAt: '2026-11-03T06:00:00Z',
  responseMin: 15,
  activeMin: 90,
  waitMin: 10,
  vendorMin: 0,
  handoverWaitMin: 5,
  downtimeMin: 120,
  transfers: 0,
  waitReason: null,
  waitSince: null,
  assignedToPersonId: null,
  handbackSince: null,
  ...over,
});

const INPUT: FlowInput = {
  timeZone: 'Asia/Kolkata',
  now: '2026-11-30T12:00:00Z',
  people: [
    { id: 'p1', name: 'Technician A', active: true },
    { id: 'p2', name: 'Technician B', active: true },
    { id: 'p3', name: 'Technician C', active: true },
  ],
  tickets: [
    ticket({ id: 't1', ref: 'BD-0101' }),
    ticket({
      id: 't2',
      ref: 'BD-0102',
      place: 'VMC-02',
      category: 'Hydraulic',
      reportedAt: '2026-11-03T08:30:00Z',
      closedAt: '2026-11-03T11:00:00Z',
      responseMin: 70,
    }),
    ticket({
      id: 't3',
      ref: 'BD-0103',
      place: 'LTH-03',
      status: 'waiting',
      closedAt: null,
      reportedAt: '2026-11-29T05:00:00Z',
      downtimeMin: null,
      waitReason: 'spares',
      waitSince: '2026-11-29T07:00:00Z',
      assignedToPersonId: 'p2',
    }),
    ticket({
      id: 't4',
      ref: 'BD-0104',
      place: 'CNC-04',
      status: 'open',
      closedAt: null,
      reportedAt: '2026-11-30T10:00:00Z',
      responseMin: null,
      activeMin: null,
      downtimeMin: null,
    }),
    ticket({ id: 't5', ref: 'PM-0201', kind: 'general', planned: true, category: null }),
  ],
  events: [{ ticketId: 't3', type: 'pause', at: '2026-11-29T07:00:00Z', reason: 'spares' }],
  stretches: [
    s('p1', 't1', ['2026-11-03T04:15:00Z', '2026-11-03T05:45:00Z'], 'close'),
    s('p2', 't1', ['2026-11-03T04:30:00Z', '2026-11-03T05:30:00Z'], 'leave'),
    s('p2', 't2', ['2026-11-03T09:40:00Z', '2026-11-03T10:50:00Z'], 'close'),
    s('p3', 't5', ['2026-11-03T03:00:00Z', '2026-11-03T08:00:00Z'], 'close'),
    s('p2', 't3', ['2026-11-29T05:20:00Z', '2026-11-29T07:00:00Z'], 'pause'),
  ],
  waitReasons: [{ code: 'spares', label: 'Waiting for spares' }],
};

function s(
  personId: string,
  ticketId: string,
  [startedAt, endedAt]: [string, string],
  endReason: 'pause' | 'leave' | 'close',
) {
  return { personId, ticketId, role: 'primary' as const, startedAt, endedAt, endReason };
}

export const workFlowSample = (day: string | null = '2026-11-03'): WorkFlowReply => ({
  ...workFlowMonth(INPUT, '2026-11', day),
  months: ['2026-10', '2026-11'],
  readAt: INPUT.now,
});
