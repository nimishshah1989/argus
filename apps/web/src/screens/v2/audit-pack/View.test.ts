// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { auditPackFixture as summary } from './sample.js';
import { AuditPackLoaded } from './View.js';

const html = renderToStaticMarkup(
  createElement(
    QueryClientProvider,
    { client: new QueryClient() },
    createElement(
      MemoryRouter,
      null,
      createElement(AuditPackLoaded, { s: summary, from: summary.from, to: summary.to }),
    ),
  ),
);

describe('Audit pack screen', () => {
  it('shows readiness, the gaps and the make button', () => {
    expect(html).toContain('40% ready');
    expect(html).toContain('No checklist on 2 machines');
    expect(html).toContain('Make audit pack (PDF)');
  });
  it('says a figure is not recorded rather than showing a zero', () => {
    expect(html).toContain('Not recorded');
  });
});
