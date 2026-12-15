// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { workFlowSample } from './sample.js';
import { WorkFlowView, workFlowUrl } from './View.js';

const render = (day: string | null) =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(
        MemoryRouter,
        null,
        createElement(WorkFlowView, {
          flow: workFlowSample(day),
          onMonth: () => {},
          onDay: () => {},
        }),
      ),
    ),
  );

describe('Work Flow screen', () => {
  const html = render('2026-11-03');

  it('opens on what needs a look now', () => {
    expect(html).toContain('Needs a look now');
    expect(html).toContain('1 not started');
    expect(html).toContain('1 paused');
    expect(html.indexOf('Needs a look now')).toBeLessThan(html.indexOf('Who was engaged'));
  });

  it('says nothing logged, never idle', () => {
    expect(html).toContain('Nothing logged');
    expect(html).not.toMatch(/\bidle\b(?! time)/i);
  });

  it('opens the chosen day with one line per person and the breakdowns raised', () => {
    expect(html).toContain('The day, 2026-11-03');
    expect(html).toContain('data-testid="day-view"');
    expect(html).toContain('BD-0101 raised at 09:30');
  });

  it('draws the day-by-day combo and shades the first half of the waiting', () => {
    expect(html).toContain('Day by day');
    expect(html).toContain('data-cut=""');
  });

  it('shows no day until one is chosen', () => {
    expect(render(null)).not.toContain('data-testid="day-view"');
  });

  it('asks the server for the month and day it shows', () => {
    expect(workFlowUrl('2026-11', '2026-11-03')).toBe(
      '/api/v1/analytics/work-flow?month=2026-11&day=2026-11-03',
    );
    expect(workFlowUrl(null, null)).toBe('/api/v1/analytics/work-flow');
  });
});
