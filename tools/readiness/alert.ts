/**
 * Nightly readiness alert (ADR 0243). Reads the scored run and the results of the workflow's jobs, and says whether
 * a person must be told: a check job failed or was cancelled, a check produced no result, or the data-integrity
 * area is red. A low score alone is not an alert: the score is a trend, a broken check is news.
 *
 *   pnpm exec tsx tools/readiness/alert.ts <readiness.json | -> "<job results>" <run url>
 *
 * Prints the issue body when an alert is due and nothing when the run is healthy.
 */
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

type Status = 'green' | 'amber' | 'red' | 'missing';
interface Scored {
  total: number;
  areas: { id: string; name: string; status: Status; detail: string }[];
}

export const ALERT_TITLE = 'Nightly readiness check failed';

/** Why this run needs a person, or an empty list when it does not. */
export function reasons(scored: Scored | undefined, jobResults: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [job, result] of Object.entries(jobResults)) {
    if (result !== 'success') out.push(`The \`${job}\` job ended ${result}.`);
  }
  if (!scored) {
    out.push('The run produced no score.');
    return out;
  }
  for (const a of scored.areas) {
    if (a.status === 'missing') out.push(`${a.name}: no result (${a.detail}).`);
  }
  const integrity = scored.areas.find((a) => a.id === 'integrity');
  if (integrity?.status === 'red') out.push(`Data integrity is red: ${integrity.detail}.`);
  return out;
}

/** "code=success sonar=failure" -> { code: 'success', sonar: 'failure' } */
export function parseJobs(text: string): Record<string, string> {
  const jobs: Record<string, string> = {};
  for (const pair of text.split(/\s+/).filter(Boolean)) {
    const [name, result] = pair.split('=');
    if (name && result) jobs[name] = result;
  }
  return jobs;
}

export function body(why: string[], scored: Scored | undefined, runUrl: string): string {
  return [
    `The nightly readiness run needs a look: ${runUrl}`,
    '',
    ...why.map((w) => `- ${w}`),
    '',
    scored ? `Score this run: ${scored.total} / 100.` : '',
    '',
    'Close this issue once it is fixed. A later failing night adds a comment here instead of a new issue (ADR 0243).',
  ].join('\n');
}

function main(): void {
  const [file, jobs, runUrl] = process.argv.slice(2);
  if (!file || jobs === undefined || !runUrl)
    throw new Error('usage: alert.ts <readiness.json | -> "<jobs>" <run url>');
  const scored =
    file !== '-' && existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as Scored)
      : undefined;
  const why = reasons(scored, parseJobs(jobs));
  if (why.length > 0) console.log(body(why, scored, runUrl));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
