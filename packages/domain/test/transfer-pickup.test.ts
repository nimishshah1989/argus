import { describe, expect, it } from 'vitest';
import {
  availableActions,
  raiseTicket,
  transition,
  TransitionError,
  type ActionTicket,
  type ActorContext,
  type Command,
  type CrewMember,
  type WorkSegment,
} from '../src/index.js';
import type { Ticket } from '../src/ticket.js';
import type { TicketEvent } from '../src/types.js';

/**
 * Bhaven's demo note D4 (ADR 0219): after a transfer to a named person, only that person may pick the job up. The
 * sender, a supervisor and an admin see no Pick up, and the server refuses their start. A supervisor re-routes a
 * handover by assigning it; a transfer to a shift (nobody named) stays open to anyone.
 */

const now = new Date('2026-01-01T12:00:00Z');
const SENDER = 'p-sender';
const RECEIVER = 'p-receiver';
const BOSS = 'p-boss';
const OTHER = 'p-other';

interface State {
  ticket: Ticket;
  events: TicketEvent[];
  segments: WorkSegment[];
  crew: CrewMember[];
}

const actor = (personId: string, role: ActorContext['role'] = 'technician'): ActorContext => ({
  role,
  loginId: `login-${personId}`,
  personId,
  shared: false,
});

function step(
  state: State,
  command: Command,
  by: ActorContext = actor(SENDER, 'supervisor'),
): State {
  return transition({ ...state, command, ctx: { ...by, now } });
}

function handedOver(to?: string): State {
  const raised = raiseTicket({
    id: 't-1',
    ref: 'BD-0001',
    kind: 'stopped',
    machineId: 'm-1',
    problem: 'X',
    reportedAt: new Date('2026-01-01T10:00:00Z'),
    raisedLoginId: 'login-raise',
    reportedByPersonId: null,
    selfStarted: false,
    startNow: false,
  });
  const working = step({ ...raised, crew: [] }, { type: 'start', personId: SENDER });
  return step(working, {
    type: 'transfer',
    personId: SENDER,
    note: 'over to you',
    ...(to ? { toPersonId: to } : {}),
  });
}

const view = (state: State): ActionTicket => ({ ...state.ticket, crew: [] });
const offersPickUp = (state: State, who: ActorContext) =>
  availableActions(view(state), who).includes('start');
const pickUp = (state: State, who: ActorContext) =>
  step(state, { type: 'start', personId: who.personId!, pickup: true }, who);

describe('picking up a transferred job (D4)', () => {
  it('offers Pick up to the named receiver only: not the sender, a supervisor or an admin', () => {
    const state = handedOver(RECEIVER);
    expect(state.ticket.handedOver).toBe(true);
    expect(offersPickUp(state, actor(RECEIVER))).toBe(true);
    expect(offersPickUp(state, actor(SENDER, 'supervisor'))).toBe(false);
    expect(offersPickUp(state, actor(BOSS, 'admin'))).toBe(false);
    expect(offersPickUp(state, actor(OTHER))).toBe(false);
  });

  it('refuses anyone else’s pick up on the server, and lets the receiver pick it up', () => {
    const state = handedOver(RECEIVER);
    for (const who of [actor(SENDER, 'supervisor'), actor(BOSS, 'admin'), actor(OTHER)]) {
      expect(() => pickUp(state, who)).toThrow(TransitionError);
    }
    const picked = pickUp(state, actor(RECEIVER));
    expect(picked.ticket.status).toBe('working');
    expect(picked.ticket.leadPersonId).toBe(RECEIVER);
    expect(picked.events.at(-1)?.type).toBe('pickup');
  });

  it('logs the transfer in the history with the receiver named on the ticket', () => {
    const state = handedOver(RECEIVER);
    expect(state.events.some((event) => event.type === 'transfer')).toBe(true);
    expect(state.ticket.transferToPersonId).toBe(RECEIVER);
  });

  it('lets a supervisor re-route the handover by assigning it to someone else', () => {
    const state = step(
      handedOver(RECEIVER),
      { type: 'assign', personId: BOSS, toPersonId: OTHER },
      actor(BOSS, 'supervisor'),
    );
    expect(offersPickUp(state, actor(OTHER))).toBe(true);
    expect(offersPickUp(state, actor(RECEIVER))).toBe(false);
    expect(pickUp(state, actor(OTHER)).ticket.leadPersonId).toBe(OTHER);
  });

  it('keeps a transfer to a shift (nobody named) open to anyone, as before', () => {
    const state = handedOver();
    expect(offersPickUp(state, actor(OTHER))).toBe(true);
    expect(offersPickUp(state, actor(SENDER, 'supervisor'))).toBe(true);
    expect(pickUp(state, actor(OTHER)).ticket.leadPersonId).toBe(OTHER);
  });
});
