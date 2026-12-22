/**
 * What the plant-data command lines (cutover:import, glossary backfill, spares collect, team shifts, pm:dates) share:
 * the write flags, the guard that writing needs staging or an explicit production yes, and one readable failure line.
 */

export interface WriteFlags {
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

export const writeFlags = (rest: readonly string[]): WriteFlags => ({
  apply: rest.includes('--apply'),
  allowRemote: rest.includes('--allow-remote'),
  productionConfirm: rest.includes('--production-confirm'),
});

/** DATABASE_URL, once `--apply` is allowed here: on staging, or with `--production-confirm`. */
export function writeDatabaseUrl(
  flags: Pick<WriteFlags, 'apply' | 'productionConfirm'>,
  usage: string,
): string {
  if (flags.apply && process.env.APP_ENV !== 'staging' && !flags.productionConfirm)
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${usage}`);
  return url;
}

/**
 * Prints why a command failed and sets exit code 1. A refused connection is an AggregateError with an empty message:
 * its code and inner errors carry the reason.
 */
export const failed =
  (command: string) =>
  (error: unknown): void => {
    const inner = error instanceof AggregateError ? error.errors.map(String) : [];
    const code = (error as { code?: unknown } | null)?.code;
    const parts = [error instanceof Error ? error.message : String(error), code, ...inner];
    console.error(`${command} failed: ${[...new Set(parts.filter(Boolean))].join('; ')}`);
    process.exitCode = 1;
  };
