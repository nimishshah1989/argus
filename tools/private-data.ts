import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Where real customer files live (ADR 0241): ARGUS_PRIVATE_DATA, or `.private-data/` at the repo root (git-ignored). */
export function privateRoot(): string {
  return process.env.ARGUS_PRIVATE_DATA || resolve(import.meta.dirname, '..', '.private-data');
}

/**
 * The full path of a real customer file, fetched by `pnpm private-data:pull`. Throws, never returns a missing path,
 * so a test that needs real data fails loudly instead of skipping.
 */
export function privateData(relativePath: string, root = privateRoot()): string {
  const full = resolve(root, relativePath);
  if (!existsSync(full))
    throw new Error(
      `private data missing: ${relativePath}. Run \`pnpm private-data:pull\` (ADR 0241).`,
    );
  return full;
}

/**
 * True when a real file is absent and this run allows that: CI sets ARGUS_PRIVATE_DATA_OPTIONAL=1 while it has no
 * way to fetch the files (ADR 0241, interim). Anywhere else a missing file throws, so a skip is never silent.
 */
export function skipWithoutPrivateData(relativePath: string): boolean {
  if (existsSync(resolve(privateRoot(), relativePath))) return false;
  if (process.env.ARGUS_PRIVATE_DATA_OPTIONAL === '1') {
    console.warn(
      `private data missing: ${relativePath}; the tests that need it are SKIPPED (ADR 0241)`,
    );
    return true;
  }
  throw new Error(
    `private data missing: ${relativePath}. Run \`pnpm private-data:pull\` (ADR 0241).`,
  );
}
