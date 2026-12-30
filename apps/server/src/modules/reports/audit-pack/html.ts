import { PRODUCT_NAME } from '@uptimo/shared/product';
import { esc } from '../html.js';
import type { AuditPack, AuditRegister, Cell } from './build.js';

/**
 * The pack as one HTML document for the PDF. Every register starts on a new page. Its controlled-form header sits
 * in the table head, so Chromium repeats it on every page the register runs to; the footer carries the pack's
 * name and "page x of y" from CSS page counters. Values are escaped; there is no script and no network.
 */

const NOT_SET = '<span class="unset">NOT SET</span>';

const CSS = `
@page { size: A4 landscape; margin: 14mm 12mm 16mm;
  @bottom-left { content: var(--foot); font: 8pt sans-serif; color: #555; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt sans-serif; color: #555; } }
* { box-sizing: border-box; }
body { font: 9pt/1.35 sans-serif; color: #111; margin: 0; }
h1 { font-size: 20pt; margin: 0 0 4mm; }
h2 { font-size: 12pt; margin: 6mm 0 2mm; }
.reg { break-before: page; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 0.4pt solid #888; padding: 1.2mm 1.6mm; text-align: left; vertical-align: top; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
.form th { background: #eee; font-weight: 600; width: 14%; }
.form td.title { font-size: 11pt; font-weight: 600; }
.cols th { background: #ddd; }
.unset { color: #b00020; font-weight: 700; }
.gaps { margin: 3mm 0; padding: 2mm 3mm; border-left: 2pt solid #b00020; background: #fdf3f4; }
.gaps li, .sum li { margin: 0.5mm 0; }
.num { text-align: right; }
.small { font-size: 8pt; color: #444; }
`;

const cell = (value: Cell): string => {
  if (value === null || value === '') return '<span class="small">-</span>';
  return esc(String(value));
};

const field = (value: string | undefined): string => (value ? esc(value) : NOT_SET);

function formHeader(reg: AuditRegister, pack: AuditPack, span: number): string {
  const h = reg.header;
  const tail = span > 6 ? `<td colspan="${span - 6}"></td>` : '';
  return `<tr class="form"><td class="title" colspan="${span}">${esc(pack.tenant)} &middot; ${esc(reg.title)}<br>
<span class="small">Period ${esc(pack.from)} to ${esc(pack.to)}. Evidence for: ${esc(reg.clauses)}</span></td></tr>
<tr class="form"><th>Form no.</th><td>${field(h.formNo)}</td><th>Revision</th><td>${field(h.revision)}</td>
<th>Revision date</th><td>${field(h.revisionDate)}</td>${tail}</tr>
<tr class="form"><th>Prepared by</th><td>${field(h.preparedBy)}</td><th>Approved by</th><td>${field(h.approvedBy)}</td>
<th>Printed</th><td>${esc(pack.generatedOn)} by ${esc(pack.generatedBy)}</td>${tail}</tr>`;
}

function registerHtml(reg: AuditRegister, pack: AuditPack): string {
  const span = Math.max(6, reg.columns.length);
  const pad = (n: number): string => (n < span ? `<td colspan="${span - n}"></td>` : '');
  const body = reg.rows.length
    ? reg.rows
        .map(
          (row) =>
            `<tr>${row.map((c) => `<td${typeof c === 'number' ? ' class="num"' : ''}>${cell(c)}</td>`).join('')}${pad(row.length)}</tr>`,
        )
        .join('')
    : `<tr><td colspan="${span}">No records in this period.</td></tr>`;
  const gaps = reg.gaps.length
    ? `<div class="gaps"><b>Missing or incomplete in the plant's records</b><ul>${reg.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>`
    : '';
  return `<section class="reg"><table>
<thead>${formHeader(reg, pack, span)}
<tr class="cols">${reg.columns.map((c) => `<th>${esc(c)}</th>`).join('')}${pad(reg.columns.length)}</tr></thead>
<tbody>${body}</tbody></table>
<ul class="sum">${reg.summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>${gaps}</section>`;
}

function cover(pack: AuditPack): string {
  const index = pack.registers
    .map(
      (r, i) => `<tr><td>${i + 1}</td><td>${esc(r.title)}</td><td>${field(r.header.formNo)}</td>
<td>${field(r.header.revision)}</td><td>${r.rows.length}</td><td>${r.gaps.length === 0 ? 'None' : `${r.gaps.length} to fix`}</td></tr>`,
    )
    .join('');
  const unset = pack.registers.filter((r) => r.headerMissing.length > 0);
  const unsetHtml = unset.length
    ? `<div class="gaps"><b>Form header fields not set</b><ul>${unset
        .map((r) => `<li>${esc(r.title)}: ${esc(r.headerMissing.join(', '))}</li>`)
        .join(
          '',
        )}</ul><span class="small">Set them in Settings, Audit forms, then print again.</span></div>`
    : '';
  return `<section><h1>Maintenance audit pack</h1>
<p>${esc(pack.tenant)}<br>Period ${esc(pack.from)} to ${esc(pack.to)}<br>
Printed ${esc(pack.generatedOn)} by ${esc(pack.generatedBy)}</p>
<p class="small">This pack is evidence drawn from the plant's own records in ${PRODUCT_NAME}. It is not a certification and does not replace the plant's quality manual. The clause references are a guide: check them against the standards you are audited to.</p>
<h2>Contents</h2><table class="cols"><thead><tr><th>#</th><th>Register</th><th>Form no.</th><th>Revision</th><th>Rows</th><th>Gaps</th></tr></thead><tbody>${index}</tbody></table>
${unsetHtml}
<h2>Not in this pack</h2><ul>${pack.notIncluded.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>`;
}

/** The footer text goes through a CSS string, so control characters, quotes, backslashes and angle brackets are removed; the rest, accents included, stays. */
const cssText = (text: string): string =>
  [...text].filter((c) => c.charCodeAt(0) > 0x1f && !'\u007f"\\<>'.includes(c)).join('');

export function renderAuditPackHtml(pack: AuditPack): string {
  const foot = cssText(`${pack.tenant} - maintenance audit pack ${pack.from} to ${pack.to}`);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Maintenance audit pack</title>
<style>:root{--foot:"${foot}"}${CSS}</style></head><body>${cover(pack)}${pack.registers.map((r) => registerHtml(r, pack)).join('')}</body></html>`;
}
