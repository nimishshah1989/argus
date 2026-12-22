/** The web attack scan area: the two ZAP reports, less the alerts triaged in accepted.json (ADR 0245). */
import { isAccepted, missing, read, type Accepted, type Area, type Status } from './score.js';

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
  const paths = (alert.instances ?? []).map((i) => zapPath(i.uri)).filter((p) => !isPlaceholder(p));
  if (paths.length === 0 && (alert.instances ?? []).length > 0) return true;
  return (paths.length ? paths : ['']).every((path) => isAccepted(accepted, 'zap', rule, path));
}

/**
 * ZAP's OpenAPI import fills each path id with the word "id" (/tickets/id/assign). Such an address names nothing:
 * the id is not a uuid, so the server answers 404 before the handler reads the body or runs its own SQL (ADR 0240).
 * What ZAP reports there is the reply varying between 404 and 422, not the code under test. Three nightly runs on
 * 21-22 Dec each flagged SQL injection on a different set of these addresses.
 */
export function isPlaceholder(path: string): boolean {
  return path.split('/').includes('id');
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
