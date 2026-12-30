import type { PmChecklistItem, PmReport, PmRequest, PmSignature, PmSignSlot } from '@uptimo/shared';
import { pmMissingSignatures } from '@uptimo/shared';
import { esc } from './html.js';

/** Everything the PM report sheet prints (ADR 0276 rule 6, the plant's own PM report form). */
export interface PmPdfInput {
  tenant: { name: string; timeZone: string };
  /** The company's own number for its PM report form (setting `audit.forms`, `pmReport`); null prints none. */
  formNo?: string | null;
  ref: string;
  /** False until the report is filed and the job takes its number: the sheet then says it is not numbered. */
  numbered: boolean;
  machine: { code: string | null; category: string | null; cell: string | null };
  planTitle: string | null;
  plannedOn: string | null;
  doneOn: string | null;
  items: readonly PmChecklistItem[];
  report: PmReport;
  /** Production's requests on this PM with maintenance's answers (ADR 0316); a sheet without any has no block. */
  requests?: readonly Omit<PmRequest, 'canAnswer'>[];
  doneBy: string[];
  generatedAt: Date;
}

const SLOT_WORDS: Record<PmSignSlot, string> = {
  maintenance: 'Not signed by maintenance',
  production: 'Not handed over to production',
  review: 'Not reviewed',
};

function dayText(value: string | null): string {
  if (!value) return '—';
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}-${month}-${year}` : value;
}

function timeText(value: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(value));
}

/** A cell as the plant says it: "Cell 7", never "Cell Cell A" when the stored name already says Cell. */
const cellText = (cell: string): string =>
  /^cell\b/i.test(cell.trim()) ? cell.trim() : `Cell ${cell.trim()}`;

function meta(label: string, value: string | null): string {
  return `<div class="meta"><div class="label">${esc(label)}</div><div class="value">${esc(value || '—')}</div></div>`;
}

/** The sheet's status line: what is still missing; absent once maintenance, production and the review have signed. */
function statusLine(report: PmReport): string {
  // filed before sign-off was in the app: no draft line, the signature boxes stay blank as on paper
  if (report.signoffs === undefined) return '';
  const missing = pmMissingSignatures(report.signoffs);
  if (missing.length === 0) return '';
  return `<div class="status">Draft: ${esc(missing.map((slot) => SLOT_WORDS[slot]).join(' · '))}</div>`;
}

function header(input: PmPdfInput): string {
  const category = input.machine.category ?? input.planTitle ?? '';
  const ref = input.numbered ? input.ref : 'PM, not numbered yet';
  return `<header>
    <div class="company">${esc(input.tenant.name)}</div>
    <h1>P.M report${category ? ` (${esc(category)})` : ''}</h1>
    <div class="doc">Preventive maintenance check points${input.formNo ? ` · Doc no: ${esc(input.formNo)}` : ''} · ${esc(ref)}</div>
  </header>
  ${statusLine(input.report)}
  <section class="metas">
    ${meta('M/c no', input.machine.code)}
    ${meta('Plan date', dayText(input.plannedOn))}
    ${meta('Actual date', dayText(input.doneOn))}
    ${meta('Category / cell', [category, input.machine.cell ? cellText(input.machine.cell) : ''].filter(Boolean).join(' / '))}
  </section>`;
}

function sections(items: readonly PmChecklistItem[]): { name: string; items: PmChecklistItem[] }[] {
  const groups: { name: string; items: PmChecklistItem[] }[] = [];
  for (const item of items) {
    const name = item.section ?? (item.kind === 'reading' ? 'Measurement' : 'Check points');
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(item);
    else groups.push({ name, items: [item] });
  }
  return groups;
}

function tickRow(item: PmChecklistItem, report: PmReport): string {
  const done = !report.undone.includes(item.id);
  const note = report.notes?.[item.id];
  const words = item.label ?? `Point ${item.point}`;
  return `<tr><td class="sr">${item.point}</td><td>${esc(words)}${
    note ? `<div class="note">Note: ${esc(note)}</div>` : ''
  }</td><td class="done ${done ? 'yes' : 'no'}">${done ? '✓' : '✗'}</td></tr>`;
}

type Reading = Extract<PmChecklistItem, { kind: 'reading' }>;

/** "Backlash: X" is group "Backlash", field "X"; a label with no colon is its own group and field. */
function splitLabel(label: string): { group: string; field: string } {
  const at = label.indexOf(':');
  if (at < 0) return { group: label, field: label };
  return { group: label.slice(0, at).trim(), field: label.slice(at + 1).trim() };
}

/**
 * One measurement of the form, as the plant's own sheet prints it: the point once with its name and unit, and each
 * axis (X, Z, run out) under it with its value; an out-of-limit value is marked.
 */
function readingRow(items: Reading[], report: PmReport): string {
  const first = items[0]!;
  const group = splitLabel(first.label).group;
  const fields = items
    .map((item) => {
      const value = report.readings[item.id];
      const out = report.outOfLimit?.includes(item.id) ? ' out' : '';
      const shown = value === undefined ? '—' : esc(String(value));
      const name =
        items.length > 1 || item.label.includes(':') ? `${esc(splitLabel(item.label).field)} ` : '';
      return `<span class="axis">${name}<strong class="reading${out}">${shown}</strong></span>`;
    })
    .join('');
  return `<tr><td class="sr">${first.point}</td><td>${esc(group)} (${esc(first.unit)})</td><td class="axes">${fields}</td></tr>`;
}

const readingsOnly = (items: readonly PmChecklistItem[]): boolean =>
  items.every((item) => item.kind === 'reading');

/** The section's rows: each tick on its own, the readings of one point together. */
function rowsOf(items: readonly PmChecklistItem[], report: PmReport): string {
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.kind !== 'reading') {
      rows.push(tickRow(item, report));
      continue;
    }
    const same: Reading[] = [item];
    while (items[i + 1]?.kind === 'reading' && items[i + 1]!.point === item.point) {
      i += 1;
      same.push(items[i] as Reading);
    }
    rows.push(readingRow(same, report));
  }
  return rows.join('');
}

function checklist(input: PmPdfInput): string {
  return sections(input.items)
    .map((group) => {
      const rows = rowsOf(group.items, input.report);
      const comment = input.report.sectionComments?.[group.name];
      return `<table><thead><tr><th class="sr">Sr</th><th>${esc(group.name)}</th>${readingsOnly(group.items) ? '<th class="axes">Reading</th>' : '<th class="done">Done</th>'}</tr></thead><tbody>${rows}</tbody></table>${
        comment
          ? `<div class="comment"><div class="label">Comments: ${esc(group.name)}</div>${esc(comment)}</div>`
          : ''
      }`;
    })
    .join('');
}

/** What production asked for on this PM, and what maintenance answered, each with who and when. */
function requests(input: PmPdfInput): string {
  if (!input.requests?.length) return '';
  const who = (name: string, at: string) =>
    `<div class="who">${esc(name)}, ${esc(timeText(at, input.tenant.timeZone))}</div>`;
  const rows = input.requests
    .map(
      (request, i) =>
        `<tr><td class="sr">${i + 1}</td><td>${esc(request.text)}${who(request.by, request.at)}</td><td>${
          request.answer
            ? `${esc(request.answer.text)}${who(request.answer.by, request.answer.at)}`
            : 'Not answered'
        }</td></tr>`,
    )
    .join('');
  return `<table class="requests"><thead><tr><th class="sr">Sr</th><th>Request from production</th><th>Maintenance's answer</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function remarks(report: PmReport): string {
  const meter = report.readings.meter;
  const parts = [
    meter === undefined
      ? ''
      : `<div class="comment"><div class="label">Meter reading</div>${esc(String(meter))}</div>`,
    report.undone.length > 0 && report.undoneReason
      ? `<div class="comment"><div class="label">Why points were not done</div>${esc(report.undoneReason)}</div>`
      : '',
    `<div class="comment"><div class="label">Remarks</div>${esc(report.comments ?? '—')}</div>`,
  ];
  return parts.join('');
}

function signature(label: string, sig: PmSignature | undefined, timeZone: string): string {
  const shown = sig
    ? `${esc(sig.name)}<div class="when">${esc(timeText(sig.at, timeZone))}</div>`
    : '—';
  const said = sig?.remarks ? `<div class="note">${esc(sig.remarks)}</div>` : '';
  return `<div class="sign"><div class="label">${esc(label)}</div><div class="value">${shown}</div>${said}</div>`;
}

function signatures(input: PmPdfInput): string {
  const signed = input.report.signoffs ?? {};
  const zone = input.tenant.timeZone;
  return `<section class="signs">
    <div class="sign"><div class="label">Attended / done by</div><div class="value">${esc(
      input.doneBy.join(', ') || '—',
    )}</div></div>
    ${signature('Reviewed by', signed.review, zone)}
    ${signature('Prod. supervisor (handover taken)', signed.production, zone)}
    ${signature('Maint. supervisor', signed.maintenance, zone)}
  </section>`;
}

const STYLES = `
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #16181d; font-family: 'Noto Sans', 'Helvetica Neue', Arial, sans-serif; font-size: 9.5pt; line-height: 1.4; }
header { border-bottom: 1px solid #d8dbe0; padding-bottom: 3mm; }
.company { font-size: 13pt; font-weight: 700; }
h1 { font-size: 11.5pt; margin: 1mm 0; }
.doc { font-size: 8.5pt; color: #6b7280; }
.status { margin-top: 3mm; padding: 2mm 3mm; border: 1px solid #b45309; color: #92400e; font-weight: 700; font-size: 9pt; }
.metas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2mm 5mm; margin: 4mm 0; }
.label { font-size: 7pt; letter-spacing: 0.06em; text-transform: uppercase; color: #6b7280; font-weight: 700; }
.value { font-size: 10pt; white-space: pre-wrap; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th { background: #eef1f7; text-align: left; font-size: 8.5pt; padding: 1.5mm 2mm; }
td { border-bottom: 1px solid #e5e7eb; padding: 1.5mm 2mm; vertical-align: top; }
.sr { width: 10mm; color: #4b5563; }
.done { width: 22mm; text-align: center; font-weight: 700; }
.axes { width: 62mm; }
.axis { display: inline-block; margin-right: 5mm; color: #4b5563; }
.axis .reading { color: #16181d; }
.done.yes { color: #047857; }
.done.no { color: #b91c1c; }
.reading.out { color: #b91c1c; }
.note { font-size: 8pt; color: #1d4ed8; margin-top: 0.5mm; }
.comment { background: #fafafc; padding: 2mm 3mm; margin-top: 2mm; white-space: pre-wrap; }
.signs { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm 8mm; margin-top: 6mm; border-top: 1px solid #d8dbe0; padding-top: 4mm; page-break-inside: avoid; }
.who { font-size: 8pt; color: #6b7280; }
.requests th, .requests td { width: 50%; }
.requests .sr { width: 10mm; }
.when { font-size: 8pt; color: #6b7280; }
footer { margin-top: 6mm; border-top: 1px solid #e5e7eb; padding-top: 2mm; font-size: 8pt; color: #8b909a; }
`;

/** The PM report sheet in the form's order: header, check points by section, readings, remarks and signatures. */
export function renderPmReportHtml(input: PmPdfInput): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>PM report ${esc(input.numbered ? input.ref : (input.machine.code ?? ''))}</title><style>${STYLES}</style></head>
<body>
${header(input)}
${checklist(input)}
${requests(input)}
${remarks(input.report)}
${signatures(input)}
<footer>Report generated ${esc(timeText(input.generatedAt, input.tenant.timeZone))}${input.formNo ? ` · ${esc(input.formNo)}` : ''}</footer>
</body>
</html>`;
}
