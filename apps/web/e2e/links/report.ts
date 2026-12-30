/**
 * Link check report: reads the `controls.jsonl` and `pages.json` of one or more `crawl.ts` runs and writes the list a
 * person reads, with totals, so "every button" is a count and every gap is named.
 *
 *   pnpm exec tsx apps/web/e2e/links/report.ts --openapi out/openapi.json --out out/links run1 run2 ...
 *
 * A fault is one of:
 * - page: a page that loaded with a failed API read, an error message, or sent the login away (to sign-in or Floor);
 * - error: a press that failed, made a failed read, showed an error, or signed the login out;
 * - dead: a press that did nothing at all (no page, no dialog, no change, no request);
 * - back: from a page a press opened (another path, not a tab of the same page), Back did not land where the press was;
 * - endpoint: a press asked for a change on an API route the server does not have;
 * - label: the words on the control share none with the page it opened, and the pair is not in `labels-ok.json`
 *   (pairs a person read and found right, with why).
 * `accepted.json` lists known faults with the reason they stand; the report shows them apart and the exit code
 * counts only new ones (1 when there is any), so the nightly run alerts on what changed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Outcome, PageRow } from './types.js';

const argv = process.argv.slice(2);
const opt = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const openapiFile = opt('openapi');
const outDir = opt('out') ?? '.';
const runs = argv.map((r) => r.replace(/\/+$/, ''));
const here = dirname(fileURLToPath(import.meta.url));
const readJson = <T>(file: string, fallback: T): T =>
  existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : fallback;

/** label pairs a person checked: `<label words>` -> `<destination shape>`, with why it is right. */
const LABELS_OK = readJson<Record<string, string>>(join(here, 'labels-ok.json'), {});
/** Known faults that stand for now, by their id, with why. */
const ACCEPTED = readJson<Record<string, string>>(join(here, 'accepted.json'), {});

const routes: { method: string; rx: RegExp }[] = [];
if (openapiFile) {
  const spec = readJson<{ paths: Record<string, Record<string, unknown>> }>(openapiFile, {
    paths: {},
  });
  for (const [path, methods] of Object.entries(spec.paths)) {
    const rx = new RegExp(`^${path.replace(/\{[^}]+\}/g, '[^/]+')}$`);
    for (const m of Object.keys(methods)) routes.push({ method: m.toUpperCase(), rx });
  }
}
const knownRoute = (call: string) => {
  if (call.startsWith('browser') || routes.length === 0) return true;
  const [method, path = ''] = call.split(' ');
  return routes.some((r) => r.method === method && r.rx.test(path));
};

const STOP = new Set(
  'open the a an of to and show shows rows behind for in on drill-down drill down view see all more page screen section it this your my go back by with these is are'.split(
    ' ',
  ),
);
const words = (s: string | undefined) =>
  new Set(
    (s ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)),
  );

/** The browser closed under a press or a page: the run was stopped, not the app at fault. */
const STOPPED = /Target page, context or browser has been closed/;
let stopped = 0;
const rows: Outcome[] = [];
const pages: (PageRow & { run: string; url: string })[] = [];
const left: string[] = [];
for (const run of runs) {
  const file = join(run, 'controls.jsonl');
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    // A run stopped by its time limit may leave half a last line.
    try {
      const o = line ? (JSON.parse(line) as Outcome) : null;
      // A press cut off when its run was stopped says nothing about the control: it counts as not reached.
      if (o && STOPPED.test(o.note ?? '')) stopped++;
      else if (o) rows.push(o);
    } catch {
      /* the cut line */
    }
  }
  for (const [url, p] of Object.entries(
    readJson<Record<string, PageRow>>(join(run, 'pages.json'), {}),
  ))
    pages.push({ ...p, run, url });
  left.push(...readJson<string[]>(join(run, 'left.json'), []));
}

type Fault = { id: string; kind: string; who: string; where: string; what: string; detail: string };
const faults: Fault[] = [];
const seen = new Set<string>();
const add = (f: Fault) => {
  if (seen.has(f.id)) return;
  seen.add(f.id);
  faults.push(f);
};
const label = (o: Outcome) => (o.via ? `${o.via} > ` : '') + o.control.label;
const path = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname;
  } catch {
    return u;
  }
};
/** Which page a URL is: its path and its `screen` (a group page draws one screen at a time) and any open drawer. */
const pageOf = (u: string) => {
  const x = new URL(u);
  return `${x.pathname}|${x.searchParams.get('screen') ?? ''}|${x.searchParams.get('drawer') ?? ''}`;
};
/** Back landed on the page it left: the same page, keeping every filter it had (it may spell out a default). */
const sameUrl = (landed: string, origin: string) => {
  const x = new URL(landed);
  const y = new URL(origin);
  return (
    pageOf(landed) === pageOf(origin) &&
    [...y.searchParams].every(([k, v]) => x.searchParams.get(k) === v)
  );
};
const who = (o: { role: string; width: number }) =>
  `${o.role} ${o.width < 600 ? 'phone' : 'laptop'}`;

/** Pages some run opened cleanly: a failure of the same page in a stopped run is not a fault. */
const opened = new Set(pages.filter((p) => !p.error).map((p) => p.shape));
for (const p of pages) {
  if (p.error && (STOPPED.test(p.error) || opened.has(p.shape))) continue;
  const role = p.run.split('/').pop() ?? p.run;
  const failed = p.failedReads.filter((r) => !r.startsWith('401'));
  const bad =
    failed.length > 0 ||
    p.error ||
    (p.redirected &&
      /\/(login|floor)$/.test(path(p.redirected)) &&
      !/\/(login|floor)/.test(p.shape));
  if (bad)
    add({
      id: `page|${p.shape}|${p.redirected ? path(p.redirected) : ''}|${failed.join(',')}`,
      kind: 'page',
      who: role,
      where: p.shape,
      what: p.title || p.heading,
      detail: [failed.join(', '), p.error, p.redirected ? `sent to ${path(p.redirected)}` : '']
        .filter(Boolean)
        .join('; '),
    });
}

for (const o of rows) {
  const id = (kind: string, extra = '') =>
    `${kind}|${o.pageShape}|${o.via ?? ''}|${o.control.key.replace(/#\d+$/, '')}|${extra}`;
  const failed = (o.failedReads ?? []).filter((r) => !r.startsWith('401') || o.note);
  // A change the checker stopped gets an empty reply, so "Could not save" after it is the checker's, not the app's.
  const faked =
    (o.mutations ?? []).length > 0 && /could not save/i.test(o.pageErrorText ?? o.note ?? '');
  if (faked) {
    // counted with the changes the press would have made
  } else if (o.result === 'error' || failed.length || o.pageErrorText || o.toError)
    add({
      id: id('error'),
      kind: 'error',
      who: who(o),
      where: o.pageShape,
      what: label(o),
      detail: [
        o.note,
        failed.join(', '),
        o.pageErrorText,
        o.toError ? `on ${o.toShape}: ${o.toError}` : '',
      ]
        .filter(Boolean)
        .join('; '),
    });
  if (o.note === 'reloaded the whole app')
    add({
      id: `reload|${o.pageShape.split('?')[0]}|${o.control.key.replace(/#\d+$/, '')}`,
      kind: 'reload',
      who: who(o),
      where: o.pageShape,
      what: label(o),
      detail: `a plain link: opening ${o.toShape} loads the whole app again, so Back has nothing behind it`,
    });
  if (o.result === 'nothing' && o.control.expanded !== 'true')
    add({
      id: id('dead'),
      kind: 'dead',
      who: who(o),
      where: o.pageShape,
      what: label(o),
      detail: `${o.control.tag} in "${o.control.region}"`,
    });
  if (
    o.back &&
    !o.back.ok &&
    o.to &&
    pageOf(o.to) !== pageOf(o.page) &&
    !sameUrl(o.back.landed, o.page)
  )
    add({
      // One fault per way in and where Back lands, however many rows lead there.
      id: `back|${o.pageShape.split('?')[0]}|${pageOf(o.to).replace(/\|([^|:]*):[^|]*$/, '|$1')}|${path(o.back.landed)}`,
      kind: 'back',
      who: who(o),
      where: o.pageShape,
      what: label(o),
      detail: `opened ${o.toShape}; ${o.back.how === 'in-app' ? `its "${o.back.label}"` : 'browser Back'} landed on ${path(o.back.landed)}${new URL(o.back.landed).search}`,
    });
  for (const call of o.mutations ?? [])
    if (!knownRoute(call))
      add({
        id: id('endpoint', call),
        kind: 'endpoint',
        who: who(o),
        where: o.pageShape,
        what: label(o),
        detail: `calls ${call}, which the server does not have`,
      });
  // A tab or filter of the same page, a ticket ref opening its ticket and a machine code opening its machine say
  // where they go by what they are: the words are checked only for a press that leaves for another page.
  const ref =
    /^(BD|PM|WR|TK|T)-?\d+$/i.test(o.control.label.trim()) && o.toShape?.startsWith('/desk/');
  const code =
    /^[A-Z]{1,4}-?\d{1,4}[A-Z]?$/.test(o.control.label.trim()) &&
    o.toShape?.startsWith('/analytics/machines/');
  if (
    o.result === 'page' &&
    o.toShape &&
    o.to &&
    pageOf(o.to) !== pageOf(o.page) &&
    !ref &&
    !code
  ) {
    const l = words(o.control.label);
    const d = words(
      `${o.toTitle} ${o.toHeading} ${o.toShape.replace(/[/?=&-]/g, ' ')} ${o.dialog ?? ''}`,
    );
    const key = `${o.control.label.replace(/[\d.,:]+/g, '#')} -> ${o.toShape}`;
    if (l.size && ![...l].some((w) => d.has(w)) && !LABELS_OK[key])
      add({
        id: `label|${key}`,
        kind: 'label',
        who: who(o),
        where: o.pageShape,
        what: label(o),
        detail: `opens ${o.toShape} "${o.toTitle}" (${o.toHeading})`,
      });
  }
}

const count = <K extends string>(xs: K[]) =>
  xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
const fresh = faults.filter((f) => !ACCEPTED[f.id]);
const byResult = count(rows.map((o) => o.result));
const found = pages.reduce((n, p) => n + p.controls, 0);
const pressed = rows.filter(
  (o) => o.result !== 'skipped' && o.result !== 'covered' && o.result !== 'not-found',
).length;
const lines = [
  '# Link check',
  '',
  `Runs: ${runs.map((r) => r.split('/').pop()).join(', ')}`,
  '',
  '| | count |',
  '| --- | ---: |',
  `| Pages opened | ${pages.length} |`,
  `| Pages found but not opened (page or time limit) | ${left.length} |`,
  `| Controls on those pages (every visible button, link, tab, row, field) | ${found} |`,
  `| Kinds of control checked (identical table rows count once) | ${rows.length} |`,
  `| Pressed | ${pressed} |`,
  `| Not pressed: same link already checked as another login | ${byResult.covered ?? 0} |`,
  `| Not pressed: disabled, sign out, or a link out of the app | ${byResult.skipped ?? 0} |`,
  `| Not reachable after a reload | ${byResult['not-found'] ?? 0} |`,
  `| Not pressed: the run was stopped mid-press | ${stopped} |`,
  `| Faults | ${faults.length} (${fresh.length} new, ${faults.length - fresh.length} known) |`,
  '',
  `Results: ${Object.entries(byResult)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')}`,
  '',
];
for (const kind of ['page', 'error', 'dead', 'back', 'endpoint', 'label']) {
  const list = faults.filter((f) => f.kind === kind);
  if (list.length === 0) continue;
  lines.push(
    `## ${kind} (${list.length})`,
    '',
    '| who | on | control | what happened | known |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const f of list)
    lines.push(
      `| ${f.who} | ${f.where} | ${f.what.replace(/\|/g, '/')} | ${f.detail.replace(/\|/g, '/')} | ${ACCEPTED[f.id] ? ACCEPTED[f.id] : ''} |`,
    );
  lines.push('');
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'links.md'), lines.join('\n'));
writeFileSync(
  join(outDir, 'links.json'),
  JSON.stringify(
    {
      pages: pages.length,
      left: left.length,
      controls: found,
      kinds: rows.length,
      pressed,
      results: byResult,
      faults,
      fresh: fresh.length,
    },
    null,
    1,
  ),
);
console.log(lines.slice(0, 16).join('\n'));
process.exitCode = fresh.length > 0 ? 1 : 0;
