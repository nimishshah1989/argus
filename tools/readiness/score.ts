import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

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
const read = (dir: string, name: string): Json | undefined =>
  existsSync(join(dir, name))
    ? (JSON.parse(readFileSync(join(dir, name), 'utf8')) as Json)
    : undefined;
const missing = (id: string, name: string, weight: number, what: string): Area => ({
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

export function api(dir: string): Area {
  if (!existsSync(join(dir, 'schemathesis.xml')))
    return missing('api', 'API correctness', 10, 'Schemathesis');
  const xml = readFileSync(join(dir, 'schemathesis.xml'), 'utf8');
  const failures =
    Number(/failures="(\d+)"/.exec(xml)?.[1] ?? 0) + Number(/errors="(\d+)"/.exec(xml)?.[1] ?? 0);
  return {
    id: 'api',
    name: 'API correctness',
    weight: 10,
    status: failures ? 'red' : 'green',
    detail: `${failures} operations failing`,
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

export function pageSpeed(dir: string): Area {
  const lh = join(dir, 'lighthouse');
  const files = existsSync(lh) ? readdirSync(lh).filter((f) => f.endsWith('.json')) : [];
  if (!files.length) return missing('page-speed', 'Page speed', 8, 'Lighthouse');
  let worst = 0;
  const misses: string[] = [];
  for (const f of files) {
    const report = JSON.parse(readFileSync(join(lh, f), 'utf8')) as {
      categories: { performance: { score: number } };
    };
    const score = Math.round(report.categories.performance.score * 100);
    const gap = pageTarget(f) - score;
    if (gap > 0) misses.push(`${f.replace('.json', '')} ${score}`);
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
      : `${files.length} pages on target`,
  };
}

export function links(dir: string): Area {
  const lychee = read(dir, 'lychee.json') as { errors?: number } | undefined;
  const crawl = read(dir, 'crawl.json') as unknown as
    { serverErrors: string[]; pageErrors: string[] }[] | undefined;
  if (!lychee && !crawl) return missing('links', 'Broken links', 4, 'lychee and the page crawl');
  const broken =
    (lychee?.errors ?? 0) +
    (crawl ?? []).filter((p) => p.serverErrors.length || p.pageErrors.length).length;
  return {
    id: 'links',
    name: 'Broken links',
    weight: 4,
    status: !lychee || !crawl ? 'amber' : band(broken, 2),
    detail: `${broken} broken`,
  };
}

type ZapReport = {
  site?: { alerts: ZapAlert[] }[];
};
type ZapAlert = {
  riskcode: string;
  alertRef?: string;
  pluginid?: string;
  instances?: { uri?: string }[];
};

/** The URL path of one place ZAP found an alert ('' when it gave none). */
const zapPath = (uri: string | undefined): string => {
  try {
    return uri ? new URL(uri).pathname : '';
  } catch {
    return uri ?? '';
  }
};

/**
 * An alert is triaged only when accepted.json covers its rule at every place ZAP found it, so an accept scoped to
 * one route (e.g. a false positive) still lets the same rule count anywhere else.
 */
function zapAccepted(accepted: Accepted, alert: ZapAlert): boolean {
  const rule = alert.alertRef ?? alert.pluginid ?? '';
  const paths = (alert.instances ?? []).map((i) => zapPath(i.uri));
  return (paths.length ? paths : ['']).every((path) => isAccepted(accepted, 'zap', rule, path));
}

/**
 * Two ZAP scans: the baseline of the signed-out live demo (zap.json) and the signed-in active API scan of the
 * local demo copy (zap-auth.json, ADR 0245). The area takes the worse of the two; one scan missing caps it at amber.
 * An alert triaged in accepted.json (tool `zap`, rule = its alertRef, path = a URL path prefix) does not count; the
 * detail says how many.
 */
export function webScan(dir: string, accepted: Accepted = []): Area {
  const scans = [
    { label: 'signed out', zap: read(dir, 'zap.json') as ZapReport | undefined },
    { label: 'signed in', zap: read(dir, 'zap-auth.json') as ZapReport | undefined },
  ];
  if (scans.every((s) => !s.zap)) return missing('web-scan', 'Web attack scan', 6, 'OWASP ZAP');
  const rank: Record<Status, number> = { green: 0, amber: 1, red: 2, missing: 1 };
  let status: Status = 'green';
  const parts: string[] = [];
  for (const { label, zap } of scans) {
    if (!zap) {
      parts.push(`${label}: did not run`);
      if (rank[status] < rank.amber) status = 'amber';
      continue;
    }
    const all = (zap.site ?? []).flatMap((s) => s.alerts);
    const alerts = all.filter((a) => !zapAccepted(accepted, a));
    const triaged = all.length - alerts.length;
    const high = alerts.filter((a) => a.riskcode === '3').length;
    const medium = alerts.filter((a) => a.riskcode === '2').length;
    const own: Status = high ? 'red' : medium ? 'amber' : 'green';
    if (rank[own] > rank[status]) status = own;
    parts.push(`${label}: ${high} high, ${medium} medium${triaged ? `, ${triaged} accepted` : ''}`);
  }
  return { id: 'web-scan', name: 'Web attack scan', weight: 6, status, detail: parts.join('; ') };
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
