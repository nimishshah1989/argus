import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

/**
 * Opens every app page signed in and records what breaks (ADR 0240): API replies of 500 or more, page errors,
 * console errors, and pages that take over 15 s. The app is one page with its own router, so a link checker that
 * reads HTML sees none of these.
 * Env: BASE (e.g. http://demo.localhost:8080), TOKEN_FILE (the JSON a sign-in returned). Writes argv[2].
 */
export const PAGES = [
  '/',
  '/analytics/today',
  '/analytics/today/action-center',
  '/analytics/today/checklist',
  '/analytics/today/dashboards',
  '/analytics/machines',
  '/analytics/machines/{machine}',
  '/analytics/breakdowns',
  '/analytics/breakdowns/new',
  '/analytics/pm',
  '/analytics/pm-dates',
  '/analytics/planner',
  '/analytics/park',
  '/analytics/cost',
  '/analytics/emergencies',
  '/analytics/forecast-scorecard',
  '/analytics/guide',
  '/analytics/reports',
  '/analytics/work-flow',
  '/desk',
  '/desk/{ticket}',
  '/desk/{ticket}/edit',
  '/desk/board',
  '/desk/fix',
  '/desk/mine',
  '/desk/team',
  '/desk/settings',
  '/chat',
  '/emergency',
  '/floor',
  '/floor/mine',
  '/floor/pm',
  '/floor/other',
  '/spares',
  '/settings',
];

export type PageResult = {
  path: string;
  ms: number;
  serverErrors: string[];
  pageErrors: string[];
  console: string[];
};

/** A page counts as broken when the server failed it or its code threw; console noise alone is reported, not failed. */
export function broken(r: PageResult): boolean {
  return r.serverErrors.length > 0 || r.pageErrors.length > 0;
}

async function firstId(base: string, token: string, path: string): Promise<string> {
  // The tenant comes from the host name, which may not resolve outside the browser: call the loopback address.
  const url = new URL(path, base);
  const host = url.host;
  url.hostname = '127.0.0.1';
  const reply = await fetch(url, { headers: { authorization: `Bearer ${token}`, host } });
  const body = (await reply.json()) as unknown;
  const rows = Array.isArray(body) ? body : ((body as { items?: unknown[] }).items ?? []);
  return String((rows[0] as { id?: string } | undefined)?.id ?? 'none');
}

async function main(): Promise<void> {
  const base = process.env.BASE ?? 'http://demo.localhost:8080';
  const login = JSON.parse(
    await import('node:fs').then((fs) => fs.readFileSync(process.env.TOKEN_FILE!, 'utf8')),
  ) as {
    token: string;
    user: { id: string; actingPersonId?: string; name: string };
  };
  const ids = {
    machine: await firstId(base, login.token, '/api/v1/machines'),
    ticket: await firstId(base, login.token, '/api/v1/tickets?limit=1'),
  };
  const host = new URL(base).hostname;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: [`--host-resolver-rules=MAP ${host} 127.0.0.1`],
  });
  const context = await browser.newContext({
    timezoneId: 'Asia/Kolkata',
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(
    ([token, user]) => {
      localStorage.setItem('uptimo_token', token);
      localStorage.setItem(
        'uptimo_who',
        JSON.stringify({ loginId: user.id, actingPersonId: user.actingPersonId, name: user.name }),
      );
    },
    [login.token, login.user] as const,
  );
  const page = await context.newPage();
  const results: PageResult[] = [];
  let current: PageResult | undefined;
  page.on('console', (m) => m.type() === 'error' && current?.console.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => current?.pageErrors.push(String(e).slice(0, 200)));
  page.on('response', (r) => {
    if (current && r.url().includes('/api/') && r.status() >= 500)
      current.serverErrors.push(`${r.status()} ${r.url().replace(base, '')}`.slice(0, 160));
  });
  for (const template of PAGES) {
    const path = template.replace('{machine}', ids.machine).replace('{ticket}', ids.ticket);
    current = { path, ms: 0, serverErrors: [], pageErrors: [], console: [] };
    const started = Date.now();
    // The chat page holds a live stream open, so the network never goes quiet: settle on load plus a pause.
    await page
      .goto(base + path, { waitUntil: 'load', timeout: 15_000 })
      .then(() => page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined))
      .catch((e: Error) => current?.pageErrors.push(`open: ${e.message.slice(0, 100)}`));
    current.ms = Date.now() - started;
    results.push(current);
    console.log(`${broken(current) ? 'BROKEN' : 'ok    '} ${current.ms} ms ${path}`);
  }
  await browser.close();
  writeFileSync(process.argv[2] ?? 'crawl.json', JSON.stringify(results, null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
