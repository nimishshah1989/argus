import type { RosterAvailabilityPort } from '@uptimo/shared';

/**
 * The roster's answer to "who is free that day" (ADR 0095). The manpower planner implements `RosterAvailabilityPort`
 * and is wired in where the modules are registered; until then nobody is known to be away, so everyone is free.
 */
const everyoneFree: RosterAvailabilityPort = async () => [];

let availability: RosterAvailabilityPort = everyoneFree;

/** Called once, where the modules are registered. Passing nothing puts the stub back (a test does). */
export function setRosterAvailability(port?: RosterAvailabilityPort): void {
  availability = port ?? everyoneFree;
}

export const rosterAvailability: RosterAvailabilityPort = (tx, tenantId, q) =>
  availability(tx, tenantId, q);
