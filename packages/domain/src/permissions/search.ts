import type { ActorContext } from '../types.js';
import { canAnalytics } from './views.js';

/** What a login's header search looks through. */
export interface SearchScope {
  machines: boolean;
  tickets: boolean;
  people: boolean;
}

/**
 * Who may search for what (DOMAIN §3). Machines and tickets are what everyone on the floor and at the desk already
 * reads (the floor's machine picker, the ticket list), so every signed-in person finds them. People are found only by
 * those who read the figures, because a person's page is an analysis page. The TV board signs in to show, not to look
 * things up, so it searches nothing.
 */
export function searchScope(ctx: Pick<ActorContext, 'role'>): SearchScope {
  if (ctx.role === 'board') return { machines: false, tickets: false, people: false };
  return {
    machines: true,
    tickets: true,
    people: canAnalytics({ role: ctx.role, loginId: '', personId: null, shared: false }),
  };
}
