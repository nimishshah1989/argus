// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { ReportDownload, reportFileName } from './report-head.js';

/**
 * The Reports page's downloads (Bhaven, 22 Dec: "the PDFs are not getting generated"). The server answers a report
 * only with the sign-in token, which a plain link never sends, so each download is a button that fetches with it.
 */
describe('the report downloads', () => {
  const draw = (href: string) =>
    renderToStaticMarkup(createElement(ReportDownload, { link: { href, label: 'Download PDF' } }));

  it('are buttons, never a bare link to the API', () => {
    for (const href of [
      '/api/v1/reports/monthly.pdf',
      '/api/v1/reports/annual.pdf',
      '/api/v1/reports/workbook.xlsx',
    ]) {
      const out = draw(href);
      expect(out).toContain('<button type="button"');
      expect(out).not.toContain('href=');
      expect(out).toContain('Download PDF');
    }
  });

  it('save under the report’s own name', () => {
    expect(reportFileName('/api/v1/reports/monthly.pdf')).toBe('Monthly_report.pdf');
    expect(reportFileName('/api/v1/reports/annual.pdf?asOf=2026-12-01')).toBe('Annual_report.pdf');
    expect(reportFileName('/api/v1/reports/workbook.xlsx')).toBe('Uptimo_data.xlsx');
    expect(reportFileName('/api/v1/reports/other.csv')).toBe('other.csv');
  });
});
