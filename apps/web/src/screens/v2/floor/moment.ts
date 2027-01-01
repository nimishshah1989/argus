import { formatDateTime } from '../../../components/format.js';
import { clock } from '../../../faces/floor/use-floor.js';

/** The plant-clock day of a moment, "2027-01-01". */
const dayOf = (iso: string, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(new Date(iso));

/**
 * A moment on a floor row, on the plant's clock: "13:19" today, "14 Nov, 13:19" on any other day, with the year in
 * another year. "Reported 13:19" on a weeks-old complaint read as today's (Cosmos, 1 Jan 2027). A missing or
 * unreadable time is left out.
 */
export function momentOf(
  iso: string | null | undefined,
  nowIso: string,
  timeZone?: string,
): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return '';
  const [then, today] = [dayOf(iso, timeZone), dayOf(nowIso, timeZone)];
  if (then === today) return clock(iso, timeZone);
  return formatDateTime(iso, timeZone, then.slice(0, 4) !== today.slice(0, 4));
}
