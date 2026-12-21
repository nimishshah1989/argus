import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('./changed-areas.sh', import.meta.url));

function flags(paths: string[]): Record<string, boolean> {
  const out = execFileSync('bash', [SCRIPT, ...paths], { encoding: 'utf8' }).trim();
  return Object.fromEntries(
    out
      .split(' ')
      .map((pair) => pair.split('='))
      .map(([k, v]) => [k, v === 'true']),
  );
}

describe('changed-areas trims pull-request CI (ADR 0248)', () => {
  it('runs only the desktop browser project for a screen change with its paperwork', () => {
    expect(
      flags([
        'apps/web/src/screens/v2/desk/View.tsx',
        'docs/loop/handoff/desk.md',
        'changes/1100-desk.md',
        'README.md',
      ]),
    ).toMatchObject({ web: true, browser_all: false });
  });

  it('runs every browser project for the kit, the shell, the specs, a catalogue or a root config', () => {
    for (const path of [
      'apps/web/src/ui/v2/table-parts.tsx',
      'apps/web/src/ui/v2/shell.tsx',
      'apps/web/e2e/floor.spec.ts',
      'packages/shared/src/i18n/board.en.ts',
      'apps/web/src/main.tsx',
      'apps/web/index.html',
      'playwright.config.ts',
      'pnpm-lock.yaml',
    ]) {
      expect(flags([path]).browser_all, path).toBe(true);
    }
  });

  it('runs every browser project when the server or a migration changes with the web', () => {
    expect(
      flags(['apps/web/src/screens/v2/desk/View.tsx', 'apps/server/src/modules/tickets/repo.ts']),
    ).toMatchObject({ server: true, web: true, browser_all: true });
    expect(flags(['packages/db/migrations/0120_x.sql']).browser_all).toBe(true);
  });

  it('leaves the server suite to loop-tests for a tools-only change', () => {
    expect(flags(['tools/check-size.ts', 'tools/check-size.test.ts'])).toEqual({
      server: false,
      web: false,
      gallery: false,
      browser_all: false,
    });
  });

  it('still runs the server suite for scripts, packages and the server', () => {
    for (const path of [
      'scripts/backup.sh',
      'packages/domain/src/a.ts',
      'apps/server/src/app.ts',
    ]) {
      expect(flags([path]).server, path).toBe(true);
    }
  });
});
