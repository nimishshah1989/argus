import { travelRupees, type TravelClaim } from '@uptimo/shared';

/**
 * The plant's Local Conveyance Report (ADR 0420 point 4), filled from the app: one person, one month, one line per trip,
 * the total, then who checked and approved it. "Received by" stays blank for the accounts person's own hand.
 */

const esc = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const VEHICLE: Record<string, string> = { two_wheeler: '2-wheeler', four_wheeler: '4-wheeler' };
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** `02/12/2026`, as the paper form writes a date. */
const dmy = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const monthName = (month: string): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? ''} ${month.slice(0, 4)}`;
const km = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** `Made-up Signer, 31/12/2026` for a signed step; blank for one not signed yet. */
function signedLine(name: string | null, at: string | null, timeZone: string): string {
  if (!name || !at) return '';
  const day = new Date(at).toLocaleDateString('en-CA', { timeZone });
  return `${esc(name)}, ${dmy(day)}`;
}

const STYLES = `
  @page { size: A4; margin: 14mm 12mm; }
  body { font-family: 'Noto Sans', Arial, sans-serif; font-size: 10.5pt; color: #111; margin: 0; }
  .head { display: grid; grid-template-columns: 1fr auto; align-items: end; border-bottom: 1.5pt solid #111; padding-bottom: 6pt; }
  h1 { font-size: 14pt; margin: 0; letter-spacing: 0.04em; text-decoration: underline; }
  .company { font-size: 12pt; font-weight: 700; text-align: right; }
  .meta { display: grid; grid-template-columns: 1fr auto; gap: 4pt 24pt; margin: 8pt 0 10pt; }
  .meta b { font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 0.75pt solid #111; padding: 3.5pt 5pt; text-align: left; vertical-align: top; }
  th { font-size: 9pt; text-transform: uppercase; background: #eee; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.total td { font-weight: 700; }
  .section { font-weight: 700; margin: 0 0 3pt; }
  .signs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16pt; margin-top: 22pt; }
  .sign { border-top: 0.75pt solid #111; padding-top: 3pt; font-size: 9pt; }
  .sign .who { font-size: 10pt; min-height: 13pt; }
  .remark { margin-top: 14pt; border-top: 0.75pt solid #111; padding-top: 3pt; font-size: 9pt; }
  .foot { margin-top: 10pt; font-size: 8pt; color: #555; }
`;

export interface ConveyanceInput {
  company: string;
  timeZone: string;
  printedOn: string;
  claim: TravelClaim;
}

export function conveyanceReportHtml({
  company,
  timeZone,
  printedOn,
  claim,
}: ConveyanceInput): string {
  const rows = claim.trips.map(
    (t) => `<tr>
      <td>${dmy(t.date)}</td><td>${esc(t.from)}</td><td>${esc(t.to)}</td>
      <td class="num">${t.times}</td><td>${VEHICLE[t.vehicle] ?? ''}</td>
      <td class="num">${km(t.km)}</td><td class="num">${travelRupees(t.ratePaise)}</td>
      <td class="num">${travelRupees(t.amountPaise)}</td>
    </tr>`,
  );
  const { totals } = claim;
  // the paper's two boxes by position, whatever the company calls its steps: the last step approves the month,
  // the first of two or more checks it; any step between goes on the line under the boxes
  const approved = claim.steps.at(-1);
  const checked = claim.steps.length > 1 ? claim.steps[0] : undefined;
  const signBox = (label: string, s: TravelClaim['steps'][number] | undefined) =>
    `<div class="sign"><div class="who">${signedLine(s?.signoff?.byName ?? null, s?.signoff?.at ?? null, timeZone)}</div>${esc(label)}</div>`;
  const others = claim.steps
    .filter((s) => s !== checked && s !== approved && s.signoff)
    .map(
      (s) =>
        `${esc(s.label)}: ${signedLine(s.signoff?.byName ?? null, s.signoff?.at ?? null, timeZone)}`,
    );
  const state =
    claim.status === 'approved'
      ? 'Approved in Uptimo'
      : claim.status === 'waiting'
        ? 'Sent for approval, not approved yet'
        : claim.status === 'refused'
          ? 'Sent back for changes'
          : 'Not sent for approval yet';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Local conveyance report</title>
<style>${STYLES}</style></head><body>
  <div class="head"><h1>LOCAL CONVEYANCE REPORT</h1><div class="company">${esc(company)}</div></div>
  <div class="meta">
    <div><b>Name of the person:</b> ${esc(claim.person.name)}</div><div><b>Date:</b> ${dmy(printedOn)}</div>
    <div><b>Month:</b> ${esc(monthName(claim.month))}</div><div><b>Status:</b> ${esc(state)}</div>
  </div>
  <p class="section">LOCAL TRAVEL:</p>
  <table>
    <thead><tr><th>Date</th><th>From</th><th>To</th><th class="num">Mode</th><th>Vehicle</th><th class="num">K.M.</th><th class="num">Rs per km</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows.join('')}
      <tr class="total"><td colspan="3">TOTAL</td><td class="num">${totals.times}</td><td></td><td class="num">${km(totals.km)}</td><td></td><td class="num">${travelRupees(totals.amountPaise)}</td></tr>
    </tbody>
  </table>
  <div class="signs">
    <div class="sign"><div class="who"></div>Received by</div>
    ${signBox('Checked by', checked)}
    ${signBox(approved?.label ?? 'Approved by', approved)}
  </div>
  <div class="remark">Any remark: ${esc([claim.remark ?? '', ...others].filter(Boolean).join(' · '))}</div>
  <p class="foot">Mode is the number of times the trip was made that day. Made in Uptimo from the trips logged in the app.</p>
</body></html>`;
}
