import type { PoolClient } from 'pg';
import type { AuthContext, Refusal } from '../../../kernel/index.js';
import { settingsWriter, type SettingsPath } from '../../plant/index.js';

/** What every step's runner is made of (ADR 0135): how a row resolves, and the plant writes it goes through. */

export type Values = Record<string, unknown>;
export type Texts = Record<string, string>;

/** What one row of a file means for the plant: which row it is, what it already holds, what it would hold. */
export interface Resolved {
  /** What names the row to a person. */
  label: string;
  /** What makes two rows of one file the same row. */
  key: string;
  /** The body keys that name the row: an upload finds the row by them and never rewrites them. */
  names: readonly string[];
  existing?: Values;
  body: Values;
}

export interface StepRunner {
  /** Reads what the plant holds and returns how one row of the file resolves against it. */
  load(tx: PoolClient, ctx: AuthContext): Promise<(values: Texts) => Resolved | string>;
  count(tx: PoolClient): Promise<number>;
  create(tx: PoolClient, ctx: AuthContext, body: Values): Promise<Refusal>;
  update(tx: PoolClient, ctx: AuthContext, target: { id: string; patch: Values }): Promise<Refusal>;
  /** A body key that came from another column (`segmentId` from "Segment code"). */
  from?: Record<string, string>;
  /** Keys an upload never changes on a row that exists, with what to tell the person. */
  locked?: Record<string, string>;
  /** What the plant holds now, as rows of the template: the download comes filled with them (ADR 0356). */
  filled?(tx: PoolClient, ctx: AuthContext): Promise<Texts[]>;
}

export const fold = (text: unknown): string =>
  String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
export const byCode = (rows: Values[], field = 'code') =>
  new Map(rows.map((row) => [fold(row[field]), row]));
/** The values a row carries, without the columns that only point at another row. */
export const without = (values: Texts, ...keys: string[]): Values =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));

export function plantStep(
  path: SettingsPath,
  load: StepRunner['load'],
  extra: Pick<StepRunner, 'from' | 'locked'> = {},
): StepRunner {
  const writer = settingsWriter(path);
  return {
    load,
    count: async (tx) => (await writer.list(tx)).length,
    create: writer.create,
    update: writer.update,
    ...extra,
  };
}
