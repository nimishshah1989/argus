import type { PoolClient } from 'pg';
import type { FloorConfig } from '@uptimo/shared';
import type { FloorPerson } from '../identity/index.js';
import { configVersion, keysOf, loadRules, OLD_KEY_HOURS, shiftsOf } from './service.js';

/** How often a phone in a shift sends a heartbeat, at most. */
export const HEARTBEAT_SECONDS = 300;

/** At least three beats inside the plant's quiet window, so one late beat never reads as "stopped reporting". */
export const heartbeatFor = (quietMinutes: number): number =>
  Math.min(HEARTBEAT_SECONDS, Math.floor((quietMinutes * 60) / 3));

const windowOut = (w: { start: Date; end: Date; code: string | null } | null) =>
  w ? { start: w.start.toISOString(), end: w.end.toISOString(), code: w.code } : null;

/** What a linked phone pulls: the rules, the code key (and the one before for a day), and its person's shifts. */
export async function phoneConfig(
  tx: PoolClient,
  tenantId: string,
  person: FloorPerson,
  now: Date,
): Promise<FloorConfig> {
  const rules = await loadRules(tx, tenantId);
  const [key, previous] = await keysOf(tx, tenantId);
  const previousUntil = key ? new Date(key.madeAt.getTime() + OLD_KEY_HOURS * 3600_000) : null;
  const previousLive = previous && previousUntil && previousUntil > now;
  const shifts = (await shiftsOf(tx, tenantId, [person], now)).get(person.id);
  return {
    configVersion: configVersion(rules, key!.version),
    person: { id: person.id, name: person.name },
    codes: {
      secret: key!.secret,
      secretVersion: key!.version,
      previousSecret: previousLive ? previous.secret : null,
      previousValidUntil: previousLive ? previousUntil.toISOString() : null,
    },
    allowSms: rules.allowSms,
    cameraInUptimo: rules.cameraInUptimo,
    autoPhoneArea: rules.autoPhoneArea,
    allowedPackages: rules.allowedPackages,
    webHosts: rules.webHosts,
    breakMinutes: rules.breakMinutes,
    graceSeconds: rules.graceSeconds,
    rssiMin: rules.rssiMin,
    heartbeatSeconds: heartbeatFor(rules.quietMinutes),
    shift: windowOut(shifts?.current ?? null),
    nextShift: windowOut(shifts?.next ?? null),
  };
}

/** The version alone, for the events reply. */
export async function currentConfigVersion(tx: PoolClient, tenantId: string): Promise<number> {
  const rules = await loadRules(tx, tenantId);
  const [key] = await keysOf(tx, tenantId);
  return configVersion(rules, key!.version);
}
