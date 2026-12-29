// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { PageGuide } from '../../../ui/v2/page-guide.js';
import { guideText, type GuidePage } from './guide.js';
import { PLANT_PAGES } from './pages.js';

const words = en as unknown as Record<string, string>;
const t = (key: string) => words[key] ?? key;
const pages: GuidePage[] = [...PLANT_PAGES.map((p) => p.page), 'sla'];

/** S84 (ADR 0348): every Settings page explains itself in three lines. */
describe('Settings page box', () => {
  it('has what it is, what it changes and an example for every page', () => {
    expect(pages.length).toBeGreaterThanOrEqual(22);
    for (const page of pages) {
      const text = guideText(page, t as never);
      for (const line of [text.what, text.changes, text.example])
        expect(line, page).not.toMatch(/^settings\.guide\./);
      if (text.related) expect(text.related.text, page).not.toMatch(/^settings\.guide\./);
    }
  });

  it('draws the three lines and a Hide button, with the related link', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(PageGuide, {
          id: 'test',
          text: guideText('ladder', t as never),
          labels: {
            label: 'About',
            what: 'What',
            changes: 'Changes',
            example: 'Example',
            related: 'Related',
            hide: 'Hide this',
            show: 'Show',
          },
        }),
      ),
    );
    expect(html).toContain('Who is told, and when');
    expect(html).toContain('Hide this');
    expect(html).toContain('href="/desk/settings"');
  });
});
