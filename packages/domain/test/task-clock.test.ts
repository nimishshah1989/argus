import { describe, expect, it } from 'vitest';
import { raiseTicket, transition, type ActorContext, type Command } from '../src/index.js';

/** Bhaven's note D10: a follow-up task's machine-stopped minutes come from the clock, never typed. */
const PERSON = 'p-1';
const reportedAt = new Date('2026-01-01T10:00:00Z');
const at = (minutes: number) => new Date(reportedAt.getTime() + minutes * 60_000);
const actor: ActorContext = { role: 'technician', loginId: 'l-1', personId: PERSON, shared: false };

function task() {
  return raiseTicket({
    id: 't-1',
    ref: 'WR-0001',
    kind: 'general',
    machineId: null,
    problem: 'Taper grinding of spindle',
    reportedAt,
    raisedLoginId: 'l-raise',
    reportedByPersonId: null,
    selfStarted: false,
    startNow: false,
  });
}

type State = ReturnType<typeof task>;
const run = (state: State, command: Command, now: Date) =>
  transition({ ...state, crew: [], command, ctx: { ...actor, now } });

function doneAfter(machineStopped: boolean | undefined, typed?: number) {
  const started = run(task(), { type: 'start', personId: PERSON, machineStopped }, at(10));
  const paused = run(started, { type: 'pause', personId: PERSON, reason: 'tea' }, at(20));
  const resumed = run(paused, { type: 'resume', personId: PERSON }, at(30));
  return run(
    resumed,
    { type: 'close', personId: PERSON, kind: 'done', isTask: true, taskDownMin: typed },
    at(55),
  );
}

describe('a follow-up task timed by the clock', () => {
  it('the start keeps the answer to "is the machine stopped?"', () => {
    const started = run(task(), { type: 'start', personId: PERSON, machineStopped: true }, at(10));
    expect(started.events.at(-1)).toMatchObject({ type: 'start', machineStopped: true });
  });

  it('machine stopped: start to done, the pause inside, as a breakdown counts its downtime', () => {
    expect(doneAfter(true).ticket.taskDownMin).toBe(45);
  });

  it('machine running: the time is recorded on the task, no downtime', () => {
    expect(doneAfter(false).ticket.taskDownMin).toBe(0);
  });

  it('a task started before the question existed keeps the minutes typed, or none', () => {
    expect(doneAfter(undefined, 12).ticket.taskDownMin).toBe(12);
    expect(doneAfter(undefined).ticket.taskDownMin ?? null).toBeNull();
  });
});
