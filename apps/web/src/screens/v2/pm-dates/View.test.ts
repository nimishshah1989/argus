// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { PmDateDetail } from './Detail.js';
import { SAMPLE } from './sample.js';
import { PmDatesView } from './View.js';

const actor = { role: 'supervisor' as const, loginId: 'l', personId: 'p', shared: false };
const wrap = (node: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(MemoryRouter, null, node),
    ),
  );

describe('PM dates screen', () => {
  const html = wrap(
    createElement(PmDatesView, { reply: SAMPLE, actor, openId: null, onOpen: () => undefined }),
  );
  it('leads with the issues, then opens on what needs the login', () => {
    expect(html).toContain('Open PM dates in the next 15 days');
    expect(html).toContain('Not agreed');
    expect(html).toContain('Where the PM load piles up');
    expect(html).toContain('Needs you (1)');
    expect(html).toContain('VMC-01');
    // the load chart's hover names every machine that day (PM5); the lists show only what needs the login
    expect(html.replace(/(title|aria-label)="[^"]*"/g, '')).not.toContain('TC-07');
  });
  it('gives production its two answers in the drawer', () => {
    const detail = wrap(
      createElement(PmDateDetail, { item: SAMPLE.items[0]!, reply: SAMPLE, actor }),
    );
    expect(detail).toContain('Agree this day');
    expect(detail).toContain('Name another day');
    expect(detail).not.toContain('>Lock<');
  });
});
