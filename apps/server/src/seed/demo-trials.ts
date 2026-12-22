import { randomInt } from 'node:crypto';
import type { Pool } from 'pg';
import { DEMO_SLUG, TRIAL_PLAN, dayPlus } from './demo-data.js';

/**
 * Prospects' trials (infra/DEMO.md, "Prospect trials"): each is a copy of the demo company, beside it in the demo's database, at an address of
 * its own (`<slug>.demo.<domain>`). It ends by itself: the night after its last day its logins stop (the company is
 * suspended, so its address answers "Unknown company" and every sign-in on it ends), and the night after that it is
 * deleted with everything in it. Nothing accumulates.
 */

export interface Trial {
  slug: string;
  name: string;
  /** The last plant day its logins work. */
  lastDay: string;
  status: string;
}

/** The most days one trial or one extension may run: a trial that is never looked at again still goes. */
export const MOST_DAYS = 30;
export const DEFAULT_DAYS = 3;

/** First labels a trial may not take: the demo itself and names that read as part of the product. */
const RESERVED = new Set([DEMO_SLUG, 'www', 'api', 'app', 'admin', 'mail', 'staging', 'cosmos']);
const SLUG = /^[a-z][a-z0-9-]{1,28}[a-z0-9]$/;

/** The address label for a prospect's name: "Acme Forgings Pvt. Ltd." gives `acme-forgings-pvt-ltd`. */
export function trialSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '');
  assertTrialSlug(slug);
  return slug;
}

export function assertTrialSlug(slug: string): void {
  if (!SLUG.test(slug))
    throw new Error(
      `trial: "${slug}" cannot be an address; use 3 to 30 letters, digits and dashes, starting with a letter`,
    );
  if (RESERVED.has(slug))
    throw new Error(`trial: "${slug}" is kept for the product; choose another`);
}

/** Letters and digits nobody misreads on a phone (no 0/o, 1/l/i). */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** A fresh password for one trial's logins, easy to type: `kq7m-x3vd-9pwe` (about 70 bits). */
export function trialPassword(): string {
  const group = (): string =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${group()}-${group()}-${group()}`;
}

export function assertDays(days: number): void {
  if (!Number.isInteger(days) || days < 1 || days > MOST_DAYS)
    throw new Error(`trial: days must be a whole number from 1 to ${MOST_DAYS}`);
}

/** The last day of a trial that starts today and runs `days` days, today counted. */
export const lastDayFor = (today: string, days: number): string => dayPlus(today, days - 1);

const TRIALS_SQL = `SELECT slug, name, substr(plan, ${TRIAL_PLAN.length + 1}) AS "lastDay", status
                      FROM tenant WHERE left(plan, ${TRIAL_PLAN.length}) = '${TRIAL_PLAN}'`;

export async function listTrials(db: Pool): Promise<Trial[]> {
  return (await db.query(`${TRIALS_SQL} ORDER BY 3, 1`)).rows as Trial[];
}

async function findTrial(db: Pool, slug: string): Promise<Trial> {
  const found = (await db.query(`${TRIALS_SQL} AND slug = $1`, [slug])).rows[0] as
    Trial | undefined;
  if (!found) throw new Error(`trial: there is no trial at "${slug}"`);
  return found;
}

/**
 * Gives a trial `days` more days, counted from its last day, or from yesterday if that has passed: a trial whose
 * logins already stopped (but is not yet deleted) opens again.
 */
export async function extendTrial(
  db: Pool,
  slug: string,
  days: number,
  today: string,
): Promise<Trial> {
  assertDays(days);
  const trial = await findTrial(db, slug);
  const from = trial.lastDay < today ? dayPlus(today, -1) : trial.lastDay;
  const lastDay = dayPlus(from, days);
  if (lastDay > dayPlus(today, MOST_DAYS))
    throw new Error(`trial: a trial may run at most ${MOST_DAYS} days ahead`);
  await db.query(
    "UPDATE tenant SET plan = $2, status = 'active', updated_at = now() WHERE slug = $1",
    [slug, `${TRIAL_PLAN}${lastDay}`],
  );
  return { ...trial, lastDay, status: 'active' };
}

/** Deletes one trial now, with everything in it. Only ever a trial: the demo and any other company are refused. */
export async function endTrial(db: Pool, slug: string): Promise<void> {
  await findTrial(db, slug);
  await db.query(`DELETE FROM tenant WHERE slug = $1 AND left(plan, ${TRIAL_PLAN.length}) = $2`, [
    slug,
    TRIAL_PLAN,
  ]);
}

/**
 * The nightly sweep: a trial past its last day is suspended (its logins stop), and one past it by more than a day is
 * deleted. Returns what it did.
 */
export async function sweepTrials(
  db: Pool,
  today: string,
): Promise<{ stopped: string[]; deleted: string[] }> {
  const trials = await listTrials(db);
  const stopped: string[] = [];
  const deleted: string[] = [];
  for (const trial of trials) {
    if (trial.lastDay < dayPlus(today, -1)) {
      await endTrial(db, trial.slug);
      deleted.push(trial.slug);
    } else if (trial.lastDay < today && trial.status === 'active') {
      await db.query("UPDATE tenant SET status = 'suspended', updated_at = now() WHERE slug = $1", [
        trial.slug,
      ]);
      stopped.push(trial.slug);
    }
  }
  return { stopped, deleted };
}
