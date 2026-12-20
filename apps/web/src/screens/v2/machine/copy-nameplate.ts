import type { Fact } from './model.js';

/**
 * The nameplate as the OEM asks for it (Bhaven's review row 42): a two-column table, field and value, one row per
 * fact, as HTML that pastes as a real table in Gmail and Outlook (each row deletable on its own), and as plain text
 * with a tab between field and value for anywhere else. Pure.
 */
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Inline styles only: a mail client keeps no stylesheet. The rules take the text's own colour: no colour is named.
const TABLE = 'border-collapse:collapse;font-family:Arial,sans-serif';
const CELL = 'border:1px solid;padding:4px 8px;text-align:left;vertical-align:top';

export function nameplateHtml(title: string, facts: readonly Fact[]): string {
  const rows = facts
    .map(
      (f) =>
        `<tr><th style="${CELL}">${escape(f.label)}</th><td style="${CELL}">${escape(f.value)}</td></tr>`,
    )
    .join('');
  return `<table style="${TABLE}"><caption style="text-align:left;padding:4px 0"><b>${escape(title)}</b></caption><tbody>${rows}</tbody></table>`;
}

export function nameplateText(title: string, facts: readonly Fact[]): string {
  return [title, ...facts.map((f) => `${f.label}\t${f.value}`)].join('\n');
}
