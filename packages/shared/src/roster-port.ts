/**
 * The two ports between the PM workflow and the manpower planner (ADR 0095). Each side implements one and consumes the
 * other; they are wired where the modules are registered, so neither module imports the other. Days are plant-local
 * `YYYY-MM-DD`. `tx` is the caller's tenant transaction, typed only by the one method the ports need, so this package
 * takes no database dependency.
 */
export interface PortTx {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

/**
 * Who is free on which day, as the roster knows it. The planner implements it; the PM module consults it before a
 * person is put on a planned PM. A person with no row for a day counts as available.
 */
export type RosterAvailabilityPort = (
  tx: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: string[] },
) => Promise<
  Array<{
    personId: string;
    day: string;
    available: boolean;
    shiftCode: string | null;
    /** The length of the person's planned work that day; absent when the roster cannot say. */
    minutes?: number | null;
    reason: 'off' | 'leave' | 'not_rostered' | null;
  }>
>;

/**
 * Who is taken by a planned PM on which day: the people assigned to a PM date that is confirmed or locked. The PM
 * module implements it; the planner shows these people as blocked.
 */
export type PmBlocksPort = (
  tx: PortTx,
  tenantId: string,
  q: { from: string; to: string },
) => Promise<
  Array<{
    personId: string;
    day: string;
    occurrenceId: string;
    machineId: string;
    role: 'primary' | 'support';
  }>
>;
