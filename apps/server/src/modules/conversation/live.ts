/**
 * The live stream of chat events (ADR 0128): each open Chat screen holds one `text/event-stream` reply, and a write
 * that changes what a member should see tells that member's open streams which chat to read again. The event carries
 * ids only, never text, so a stream never shows what the routes would not.
 *
 * One server process serves the plant (infra/docker-compose.yml), so the list of open streams is kept in memory. A
 * second server process would need Postgres LISTEN/NOTIFY between them (ADR 0128, "Later").
 */
export type LiveKind = 'message' | 'read' | 'thread';
export interface LiveEvent {
  kind: LiveKind;
  threadId: string;
}

interface Listener {
  tenantId: string;
  personId: string;
  send: (event: LiveEvent) => void;
}

const listeners = new Set<Listener>();

/** Starts listening for one person; returns the function that stops it. */
export function listen(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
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
