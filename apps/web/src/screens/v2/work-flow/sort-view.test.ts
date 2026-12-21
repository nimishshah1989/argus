// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { workFlowSample } from './sample.js';
import { WorkFlowView } from './View.js';

const render = (person: string | null) =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(
        MemoryRouter,
        null,
        createElement(WorkFlowView, {
          flow: workFlowSample(null),
          person,
          onMonth: () => {},
          onDay: () => {},
        }),
      ),
    ),
  );

describe('the Work flow Sort on the page (Bhaven row 69)', () => {
  it('offers the old page’s Sort, Name first, on the people panel', () => {
    const html = render(null);
    const select = html.match(
      /<select[^>]*>(?:(?!<\/select>).)*Hours logged(?:(?!<\/select>).)*<\/select>/s,
    )?.[0];
    expect(select).toBeDefined();
    expect(select).toMatch(
      /<option value="name"[^>]*>Name<\/option><option value="hours"[^>]*>Hours logged/,
    );
    expect(html.indexOf('>Sort<')).toBeGreaterThan(html.indexOf('Who was engaged'));
  });

  it('has no Sort on one person’s own work flow', () => {
    const flow = workFlowSample(null);
    const one = flow.people[0]!.personId;
    expect(render(one)).not.toContain('>Sort<');
  });
});
