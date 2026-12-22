import type { Figures } from '@uptimo/domain';
import type { StoredReport } from '../tickets/index.js';

type ShownKey = 'responseMin' | 'repairMin' | 'downtimeMin';

/**
 * The report's minutes as the ticket page shows them (D6): a minute the report kept from the ticket's stored figures
 * is printed the way the page prints it; one changed on the report form is printed as written.
 */
export function shownReport(
  report: StoredReport | null,
  stored: Figures,
  shown: Figures | null,
): StoredReport | null {
  if (!report || !shown) return report;
  const pick = <K extends ShownKey>(key: K) =>
    report[key] === stored[key] ? (shown[key] ?? report[key]) : report[key];
  return {
    ...report,
    responseMin: pick('responseMin'),
    repairMin: pick('repairMin'),
    downtimeMin: pick('downtimeMin') ?? report.downtimeMin,
  };
}
