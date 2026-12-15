/**
 * The live stream of chat events (ADR 0128): each open Chat screen holds one `text/event-stream` reply, and a write
 * that changes what a member should see tells that member's open streams which chat to read again. The event carries
 * ids only, never text, so a stream never shows what the routes would not.
 *
 * Typing and online (ADR 0129) ride on the same streams and are never stored: a person is online while at least one
 * of their Chat screens is open, and "typing" lasts only until the phone stops saying so.
 *
 * One server process serves the plant (infra/docker-compose.yml), so the list of open streams is kept in memory. A
 * second server process would need Postgres LISTEN/NOTIFY between them (ADR 0128, "Later").
 */
import type { LiveEvent } from '@uptimo/shared';

export type { LiveEvent };
export type LiveKind = 'message' | 'read' | 'thread';

interface Listener {
  tenantId: string;
  personId: string;
  send: (event: LiveEvent) => void;
}

const listeners = new Set<Listener>();

const streamsOf = (tenantId: string, personId: string): number =>
  [...listeners].filter((l) => l.tenantId === tenantId && l.personId === personId).length;

/** Tells every open stream of the plant except the person's own. */
function publishAll(tenantId: string, event: LiveEvent, except: string): void {
  const others = [...listeners].filter((l) => l.tenantId === tenantId && l.personId !== except);
  publish(
    tenantId,
    others.map((l) => l.personId),
    event,
  );
}

/**
 * Starts listening for one person; returns the function that stops it. The person's first open screen and the
 * closing of their last one tell the plant, so everyone's "online" marks move.
 */
export function listen(listener: Listener): () => void {
  const { tenantId, personId } = listener;
  const presence = () => publishAll(tenantId, { kind: 'online', personId }, personId);
  const first = streamsOf(tenantId, personId) === 0;
  listeners.add(listener);
  if (first) presence();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    listeners.delete(listener);
    if (streamsOf(tenantId, personId) === 0) presence();
  };
}

/** The people of this plant with at least one Chat screen open. */
export function onlinePeople(tenantId: string): string[] {
  const ids = [...listeners].filter((l) => l.tenantId === tenantId).map((l) => l.personId);
  return [...new Set(ids)].sort();
}

/** Tells every open stream of these people of this plant. A stream that fails to take it is dropped. */
export function publish(tenantId: string, personIds: readonly string[], event: LiveEvent): void {
  const to = new Set(personIds);
  for (const listener of listeners) {
    if (listener.tenantId !== tenantId || !to.has(listener.personId)) continue;
    try {
      listener.send(event);
    } catch {
      listeners.delete(listener);
    }
  }
}

/** How many streams are open: for tests and the health of the process. */
export const openStreams = (): number => listeners.size;

/** Events a write raised, sent only once its transaction has committed, so a reader never asks too early. */
export class Outbox {
  private readonly queued: { personIds: string[]; event: LiveEvent }[] = [];
  constructor(private readonly tenantId: string) {}
  add(personIds: string[], event: LiveEvent): void {
    this.queued.push({ personIds, event });
  }
  flush(): void {
    for (const { personIds, event } of this.queued.splice(0))
      publish(this.tenantId, personIds, event);
  }
}
