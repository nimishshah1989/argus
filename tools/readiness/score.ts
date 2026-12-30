import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { webScan } from './zap.js';

export { webScan };

/**
 * The production-readiness score (ADR 0240): twelve areas, weights summing to 100, each green (full weight),
 * amber (half) or red (none). An area whose tool did not run is "missing" and scores 0, so a broken step can
 * never look like a pass. Pass marks are the tightened ones from the 21 Dec first run.
 * Usage: tsx tools/readiness/score.ts <outputs dir>   writes readiness.json and readiness.md into that dir.
 */
export type Status = 'green' | 'amber' | 'red' | 'missing';
export type Area = { id: string; name: string; weight: number; status: Status; detail: string };
export type Accepted = { tool: string; rule: string; path: string; reason: string }[];

const POINTS: Record<Status, number> = { green: 1, amber: 0.5, red: 0, missing: 0 };

/** Code that ships or runs the product; findings in tests, tools and research notes do not count. */
export function isProductPath(path: string): boolean {
  if (/(^|\/)(test|e2e|__tests__|fixtures)\//.test(path) || /\.(test|spec)\.[tj]sx?$/.test(path))
    return false;
  return /^(apps\/[^/]+\/src|packages\/[^/]+\/src|infra|\.github\/workflows)\//.test(path);
}

export function isAccepted(accepted: Accepted, tool: string, rule: string, path: string): boolean {
  return accepted.some(
    (a) => a.tool === tool && (a.rule === rule || a.rule === '*') && path.startsWith(a.path),
  );
}

export function band(count: number, amberAt: number): Status {
  if (count === 0) return 'green';
  return count <= amberAt ? 'amber' : 'red';
}

export function total(areas: Area[]): number {
  return Math.round(areas.reduce((sum, a) => sum + a.weight * POINTS[a.status], 0) * 10) / 10;
}

type Json = Record<string, unknown>;
export const read = (dir: string, name: string): Json | undefined =>
  existsSync(join(dir, name))
    ? (JSON.parse(readFileSync(join(dir, name), 'utf8')) as Json)
    : undefined;
export const missing = (id: string, name: string, weight: number, what: string): Area => ({
  id,
  name,
  weight,
  status: 'missing',
  detail: `${what} did not run`,
});

export function secrets(dir: string, accepted: Accepted): Area {
  const g = read(dir, 'gitleaks.json') as unknown as { RuleID: string; File: string }[] | undefined;
  if (!g) return missing('secrets', 'Leaked secrets', 8, 'gitleaks');
  const open = g.filter((f) => !isAccepted(accepted, 'gitleaks', f.RuleID, f.File));
  return {
    id: 'secrets',
    name: 'Leaked secrets',
    weight: 8,
    status: open.length ? 'red' : 'green',
    detail: `${open.length} open of ${g.length}`,
  };
}

type Sarif = { runs: { tool: { driver: { rules?: Json[] } }; results: Json[] }[] };

/** CodeQL results of security severity 7 or more in shipped code that nobody has triaged as false. */
export function codeqlOpen(sarif: Sarif, accepted: Accepted): number {
  let open = 0;
  for (const run of sarif.runs) {
    const severity = new Map(
      (run.tool.driver.rules ?? []).map((r) => [
        r.id as string,
        Number((r.properties as Json | undefined)?.['security-severity'] ?? 0),
      ]),
    );
    for (const r of run.results) {
      const location = (
        r.locations as { physicalLocation: { artifactLocation: { uri: string } } }[]
      )[0];
      const path = location?.physicalLocation.artifactLocation.uri ?? '';
      const rule = r.ruleId as string;
      if (
        (severity.get(rule) ?? 0) >= 7 &&
        isProductPath(path) &&
        !isAccepted(accepted, 'codeql', rule, path)
      )
        open += 1;
    }
  }
  return open;
}

/** Semgrep ERROR results in shipped code that nobody has triaged as false. */
export function semgrepOpen(results: Json[], accepted: Accepted): number {
  return results.filter((r) => {
    const path = r.path as string;
    return (
      (r.extra as Json).severity === 'ERROR' &&
      isProductPath(path) &&
      !isAccepted(accepted, 'semgrep', r.check_id as string, path)
    );
  }).length;
}

export function codeSecurity(dir: string, accepted: Accepted): Area {
  const sarif = read(dir, 'codeql.sarif') as Sarif | undefined;
  const semgrep = read(dir, 'semgrep.json') as { results: Json[] } | undefined;
  if (!sarif && !semgrep)
    return missing('code-security', 'Security bugs in code', 10, 'CodeQL and Semgrep');
  const open =
    (sarif ? codeqlOpen(sarif, accepted) : 0) +
    (semgrep ? semgrepOpen(semgrep.results, accepted) : 0);
  const oneMissing = !sarif || !semgrep;
  return {
    id: 'code-security',
    name: 'Security bugs in code',
    weight: 10,
    status: oneMissing ? 'amber' : band(open, 3),
    detail: `${open} open high findings in shipped code${oneMissing ? '; one scanner did not run' : ''}`,
  };
}

export function packages(dir: string): Area {
  const image = read(dir, 'trivy-image.json') as
    { Results?: { Vulnerabilities?: Json[] }[] } | undefined;
  if (!image)
    return missing('packages', 'Vulnerable packages and server image', 8, 'Trivy image scan');
  const files = read(dir, 'trivy-fs.json') as
    { Results?: { Vulnerabilities?: Json[] }[] } | undefined;
  const vulns = [...(image.Results ?? []), ...(files?.Results ?? [])].flatMap(
    (r) => r.Vulnerabilities ?? [],
  );
  const critical = vulns.filter((v) => v.Severity === 'CRITICAL').length;
  const fixableHigh = vulns.filter((v) => v.Severity === 'HIGH' && v.FixedVersion).length;
  const status: Status = critical ? 'red' : fixableHigh ? 'amber' : 'green';
  return {
    id: 'packages',
    name: 'Vulnerable packages and server image',
    weight: 8,
    status,
    detail: `${critical} critical, ${fixableHigh} high with a fix`,
  };
}

type Reach = { operations: number; with2xx: number; serverErrors: number };

/** Share of operations that answered 2xx at least once, in percent with one decimal. */
export function reachPct(reach: Reach): number {
  return reach.operations ? Math.round((1000 * reach.with2xx) / reach.operations) / 10 : 0;
}

export function api(dir: string): Area {
  if (!existsSync(join(dir, 'schemathesis.xml')))
    return missing('api', 'API correctness', 10, 'Schemathesis');
  const xml = readFileSync(join(dir, 'schemathesis.xml'), 'utf8');
  const failures =
    Number(/failures="(\d+)"/.exec(xml)?.[1] ?? 0) + Number(/errors="(\d+)"/.exec(xml)?.[1] ?? 0);
  // Pass mark (docs/TESTING.md section 11): no failing operation, and at least 80% of operations answer 2xx once.
  const reach = read(dir, 'fuzz-share.json') as Reach | undefined;
  if (!reach)
    return {
      id: 'api',
      name: 'API correctness',
      weight: 10,
      status: failures ? 'red' : 'amber',
      detail: `${failures} operations failing; 2xx share not measured`,
    };
  const pct = reachPct(reach);
  const status: Status = failures + reach.serverErrors ? 'red' : pct >= 80 ? 'green' : 'amber';
  return {
    id: 'api',
    name: 'API correctness',
    weight: 10,
    status,
    detail: `${failures} operations failing, ${reach.serverErrors} server errors, ${reach.with2xx} of ${reach.operations} operations answered 2xx (${pct}%)`,
  };
}

export function load(dir: string): Area {
  const k6 = read(dir, 'k6.json') as { metrics: Record<string, Json> } | undefined;
  if (!k6) return missing('load', 'Load and latency', 10, 'k6');
  const p99 = Number(k6.metrics.http_req_duration?.['p(99)'] ?? Infinity);
  const checks = k6.metrics.checks as { fails?: number } | undefined;
  const crashes = Number(checks?.fails ?? 0);
  const status: Status = crashes ? 'red' : p99 < 1000 ? 'green' : p99 < 2000 ? 'amber' : 'red';
  return {
    id: 'load',
    name: 'Load and latency',
    weight: 10,
    status,
    detail: `p99 ${Math.round(p99)} ms, ${crashes} failed checks`,
  };
}

/** Desktop 90+; phone 90+ for Floor pages and 80+ for the rest. Amber when every miss is within 10 points. */
export function pageTarget(file: string): number {
  if (file.startsWith('desktop')) return 90;
  return file.includes('floor') ? 90 : 80;
}

/** The page a report belongs to: `mobile_floor.run2.json` and `mobile_floor.json` are both `mobile_floor`. */
export const pageOf = (file: string): string => file.replace(/(\.run\d+)?\.json$/, '');

/** The middle value (the lower middle for an even count), so one slow run of three does not set the score. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** Each page's performance score: the median of its runs (phone pages run 3 times, lighthouse.sh). */
function pageScores(lh: string, files: string[]): Map<string, number> {
  const runs = new Map<string, number[]>();
  for (const f of files) {
    const report = JSON.parse(readFileSync(join(lh, f), 'utf8')) as {
      categories: { performance: { score: number } };
    };
    const page = pageOf(f);
    runs.set(page, [
      ...(runs.get(page) ?? []),
      Math.round(report.categories.performance.score * 100),
    ]);
  }
  return new Map([...runs].map(([page, scores]) => [page, median(scores)]));
}

export function pageSpeed(dir: string): Area {
  const lh = join(dir, 'lighthouse');
  const files = existsSync(lh) ? readdirSync(lh).filter((f) => f.endsWith('.json')) : [];
  if (!files.length) return missing('page-speed', 'Page speed', 8, 'Lighthouse');
  const scores = pageScores(lh, files);
  let worst = 0;
  const misses: string[] = [];
  for (const [page, score] of scores) {
    const gap = pageTarget(page) - score;
    if (gap > 0) misses.push(`${page} ${score}`);
    worst = Math.max(worst, gap);
  }
  const status: Status = worst <= 0 ? 'green' : worst <= 10 ? 'amber' : 'red';
  return {
    id: 'page-speed',
    name: 'Page speed',
    weight: 8,
    status,
    detail: misses.length
      ? `below target: ${misses.join(', ')}`
      : `${scores.size} pages on target (phone pages: median of 3 runs)`,
  };
}

export function links(dir: string): Area {
  const lychee = read(dir, 'lychee.json') as { errors?: number } | undefined;
  const crawl = read(dir, 'crawl.json') as unknown as
    { serverErrors: string[]; pageErrors: string[] }[] | undefined;
  // The link check (apps/web/e2e/links/report.ts): buttons and links pressed as each role; `fresh` counts the faults
  // its accepted list does not name. Optional, so a night without it scores as before.
  const pressed = read(dir, 'links.json') as { fresh?: number; pressed?: number } | undefined;
  if (!lychee && !crawl) return missing('links', 'Broken links', 4, 'lychee and the page crawl');
  const wrong = pressed?.fresh ?? 0;
  const broken =
    (lychee?.errors ?? 0) +
    (crawl ?? []).filter((p) => p.serverErrors.length || p.pageErrors.length).length +
    wrong;
  return {
    id: 'links',
    name: 'Broken links',
    weight: 4,
    status: !lychee || !crawl ? 'amber' : band(broken, 2),
    detail: pressed
      ? `${broken} broken (${wrong} from ${pressed.pressed ?? 0} buttons and links pressed; see links.md)`
      : `${broken} broken`,
  };
}

export function quality(dir: string, accepted: Accepted): Area {
  const sonar = read(dir, 'sonar.json') as
    | {
        duplication: number;
        issues: { rule: string; component: string; severity: string; type: string }[];
      }
    | undefined;
  if (!sonar) return missing('quality', 'Code quality and duplication', 6, 'SonarQube');
  const serious = sonar.issues.filter(
    (i) =>
      (i.severity === 'BLOCKER' || i.severity === 'CRITICAL') &&
      i.type !== 'CODE_SMELL' &&
      isProductPath(i.component.split(':').pop() ?? '') &&
      !isAccepted(accepted, 'sonar', i.rule, i.component.split(':').pop() ?? ''),
  ).length;
  const status: Status =
    serious === 0 && sonar.duplication < 3
      ? 'green'
      : serious <= 10 && sonar.duplication < 5
        ? 'amber'
        : 'red';
  return {
    id: 'quality',
    name: 'Code quality and duplication',
    weight: 6,
    status,
    detail: `${serious} open blocker/critical, duplication ${sonar.duplication}%`,
  };
}

export function integrity(dir: string): Area {
  const result = read(dir, 'integrity.json') as
    { problems: number; latent: number; validateExit: number } | undefined;
  if (!result) return missing('integrity', 'Data integrity', 12, 'the data checks');
  // problems: rows that are wrong now (a company table without row security, a row pointing at another company's
  // row). latent: links the schema does not force to stay inside one company, so a bug could make one.
  const status: Status =
    result.problems > 0 || result.validateExit !== 0
      ? 'red'
      : result.latent > 0
        ? 'amber'
        : 'green';
  return {
    id: 'integrity',
    name: 'Data integrity',
    weight: 12,
    status,
    detail: `${result.problems} problem rows, ${result.latent} links not held to one company, whole-database check exit ${result.validateExit}`,
  };
}

/** Areas no tool can see from CI (repo visibility, branch protection, restores) are judged by hand in manual.json. */
export function manual(file: string, now: Date): Area[] {
  const rows = JSON.parse(readFileSync(file, 'utf8')) as {
    id: string;
    name: string;
    weight: number;
    status: Status;
    checked: string;
    note: string;
  }[];
  return rows.map((r) => {
    const ageDays = (now.getTime() - Date.parse(r.checked)) / 86_400_000;
    const stale = ageDays > 35;
    const status: Status = stale && r.status === 'green' ? 'amber' : r.status;
    return {
      id: r.id,
      name: r.name,
      weight: r.weight,
      status,
      detail: `${r.note} (checked ${r.checked}${stale ? ', stale' : ''})`,
    };
  });
}

export function scoreAll(dir: string, accepted: Accepted, manualFile: string, now: Date): Area[] {
  return [
    ...manual(manualFile, now),
    secrets(dir, accepted),
    codeSecurity(dir, accepted),
    packages(dir),
    api(dir),
    load(dir),
    pageSpeed(dir),
    links(dir),
    webScan(dir, accepted),
    quality(dir, accepted),
    integrity(dir),
  ];
}

export function markdown(areas: Area[]): string {
  const icon: Record<Status, string> = { green: '🟢', amber: '🟠', red: '🔴', missing: '⚪' };
  const rows = areas.map(
    (a) =>
      `| ${icon[a.status]} ${a.name} | ${a.status} | ${a.weight * POINTS[a.status]} / ${a.weight} | ${a.detail} |`,
  );
  return [
    `## Production readiness: ${total(areas)} / 100`,
    '',
    '| Area | Status | Points | Detail |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

function main(): void {
  const dir = process.argv[2];
  if (!dir) throw new Error('usage: tsx tools/readiness/score.ts <outputs dir>');
  const here = new URL('.', import.meta.url).pathname;
  const accepted = JSON.parse(readFileSync(join(here, 'accepted.json'), 'utf8')) as Accepted;
  const areas = scoreAll(dir, accepted, join(here, 'manual.json'), new Date());
  writeFileSync(
    join(dir, 'readiness.json'),
    JSON.stringify({ total: total(areas), areas }, null, 1),
  );
  writeFileSync(join(dir, 'readiness.md'), markdown(areas));
  console.log(markdown(areas));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
