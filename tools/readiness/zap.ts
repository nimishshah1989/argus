/** The web attack scan area: the two ZAP reports, less the alerts triaged in accepted.json (ADR 0245). */
import { isAccepted, missing, read, type Accepted, type Area, type Status } from './score.js';
import type { PathStatuses } from './zap-status.js';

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
function zapAccepted(accepted: Accepted, alert: ZapAlert, statuses: PathStatuses): boolean {
  const rule = alert.alertRef ?? alert.pluginid ?? '';
  const all = (alert.instances ?? []).map((i) => zapPath(i.uri));
  const paths = all.filter((path) => !namedNothing(path, statuses));
  if (all.length > 0 && paths.length === 0) return true;
  return (paths.length ? paths : ['']).every((path) => isAccepted(accepted, 'zap', rule, path));
}

/**
 * ZAP's OpenAPI import fills each path id with the word "id" (/tickets/id/assign). Such an address names nothing
 * when the server answered 404 to every request ZAP made there (zap-status.json, from the scan's own server log):
 * the handler never ran, so an alert there is the reply varying, not the code. Three nightly runs on 21-22 Dec each
 * flagged SQL injection on a different set of these addresses. A placeholder address that ever answered anything
 * else (422, 200, 429 ...), or one with no log, still counts, as does every alert on a real route.
 */
export function namedNothing(path: string, statuses: PathStatuses): boolean {
  if (!path.split('/').includes('id')) return false;
  const seen = Object.keys(statuses[path] ?? {});
  return seen.length > 0 && seen.every((code) => code === '404');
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
  const statuses = (read(dir, 'zap-status.json') ?? {}) as PathStatuses;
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
    const alerts = all.filter((a) => !zapAccepted(accepted, a, statuses));
    const triaged = all.length - alerts.length;
    const high = alerts.filter((a) => a.riskcode === '3').length;
    const medium = alerts.filter((a) => a.riskcode === '2').length;
    const own: Status = high ? 'red' : medium ? 'amber' : 'green';
    if (rank[own] > rank[status]) status = own;
    parts.push(`${label}: ${high} high, ${medium} medium${triaged ? `, ${triaged} accepted` : ''}`);
  }
  return { id: 'web-scan', name: 'Web attack scan', weight: 6, status, detail: parts.join('; ') };
}
