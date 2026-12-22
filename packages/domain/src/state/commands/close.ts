import { canClose } from '../../permissions.js';
import { asksSignoff } from '../../signoff.js';
import { apply, assertWorking, clampAt, closeSegments, TransitionError } from '../helpers.js';
import type { Command, TransitionInput, TransitionResult } from '../types.js';
import { start } from './start.js';

type CloseCommand = Extract<Command, { type: 'close' }>;

/**
 * A follow-up task is finished in one step: left open, it is started by the person closing it, at the close time,
 * and then closed. Any other open ticket must be worked first.
 */
export function close(input: TransitionInput, command: CloseCommand): TransitionResult {
  if (!(command.isTask && input.ticket.status === 'open')) return closeWorking(input, command);
  const started = start(input, { type: 'start', personId: command.personId, at: command.at });
  return closeWorking({ ...input, ...started }, command);
}

/**
 * A follow-up task's machine-stopped minutes from the clock (Bhaven's note D10): from the start where the person said
 * the machine is stopped to the finish, pauses inside, as a breakdown's downtime counts them; 0 when they said it
 * runs. Undefined when nobody was asked, so the minutes stay unset rather than a guessed 0.
 */
function clockedDownMin(input: TransitionInput, at: Date): number | undefined {
  const start = input.events.find((event) => event.type === 'start' || event.type === 'pickup');
  if (start?.machineStopped === undefined) return undefined;
  if (!start.machineStopped) return 0;
  return Math.min(
    TASK_DOWN_MAX,
    Math.max(0, Math.round((at.getTime() - start.at.getTime()) / 60_000)),
  );
}

/** The most a task's machine-stopped minutes may hold (the column's limit): a day. */
const TASK_DOWN_MAX = 1440;

function closeWorking(input: TransitionInput, command: CloseCommand): TransitionResult {
  assertWorking(input);
  if (
    !canClose(
      {
        role: input.ctx.role,
        loginId: input.ctx.loginId,
        personId: input.ctx.personId,
        shared: input.ctx.shared,
        grants: input.ctx.grants,
      },
      {
        raisedLoginId: input.ticket.raisedLoginId,
        leadPersonId: input.ticket.leadPersonId,
        startedAt: input.ticket.startedAt,
        status: input.ticket.status,
        crew: input.crew,
      },
    )
  ) {
    throw new TransitionError('Not allowed to close');
  }
  const at = clampAt(command.at ?? input.ctx.now, input);
  const taskDownMin =
    command.taskDownMin ?? (command.isTask ? clockedDownMin(input, at) : undefined);
  const ticket = {
    status: 'closed' as const,
    closedAt: at,
    closedByPersonId: command.personId,
    closeKind: command.kind,
    closeNote: command.note ?? null,
    ...(taskDownMin === undefined ? {} : { taskDownMin }),
  };
  return apply(input, {
    ticket,
    event: {
      type: 'close',
      reason: command.note,
      handbackRequested: asksSignoff(
        input.ticket,
        command.kind,
        command.isTask === true && command.keptInternal !== true,
      ),
    },
    at,
    segments: closeSegments(input.segments, at),
  });
}
