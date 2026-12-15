// @vitest-environment node
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { SpareLine } from '@uptimo/shared';
import '../../../i18n/index.js';
import { ticketKey } from './api.js';
import { SparesPicker } from './Picker.js';
import { sparesSample } from './sample.js';
import { StockTab } from './StockTab.js';

const render = (node: ReactElement, client = new QueryClient()) =>
  renderToStaticMarkup(
    createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, node)),
  );

const line = (over: Partial<SpareLine>): SpareLine => ({
  id: '00000000-0000-4000-8000-000000000010',
  ticketId: '00000000-0000-4000-8000-000000000020',
  spareId: '00000000-0000-4000-8000-0000000000a1',
  code: 'BRG-6205',
  name: 'Bearing 6205 ZZ',
  unit: 'nos',
  pending: false,
  qty: 2,
  unitCost: null,
  issuedAt: '2026-12-15T01:04:00.000Z',
  issuedByPersonId: null,
  sentAt: null,
  voidedAt: null,
  overrideReason: null,
  ...over,
});

describe('Spares screen', () => {
  it('opens Stock on the short spares, with the line that says how many and by which file', () => {
    const html = render(
      createElement(StockTab, { list: sparesSample, canManage: true, onFiles: () => {} }),
    );
    expect(html).toContain('2 of 3 spares are at or below their minimum.');
    expect(html).toContain('Below zero');
    expect(html.indexOf('BRG-6205')).toBeLessThan(html.indexOf('HO-68'));
  });

  it('says stock arrives by the SAP upload when nothing was loaded, and makes up no figure', () => {
    const empty = {
      spares: [],
      counts: { all: 0, low: 0, critical: 0, pending: 0 },
      stockAsOf: null,
    };
    const html = render(
      createElement(StockTab, { list: empty, canManage: true, onFiles: () => {} }),
    );
    expect(html).toContain('No spare stock yet');
    expect(html).toContain('Load the SAP stock file');
    expect(html).not.toContain('<table');
    const reader = render(
      createElement(StockTab, { list: empty, canManage: false, onFiles: () => {} }),
    );
    expect(reader).not.toContain('Load the SAP stock file');
  });

  it('lists a job’s lines with Remove, marks a typed name, and keeps sent lines', () => {
    const client = new QueryClient();
    const id = '00000000-0000-4000-8000-000000000020';
    client.setQueryData(ticketKey(id), {
      lines: [
        line({}),
        line({ id: 'b', name: 'Coupling spider L100', qty: 1, pending: true }),
        line({ id: 'c', name: 'V belt B-52', qty: 1, sentAt: '2026-12-15T02:00:00.000Z' }),
        line({ id: 'd', name: 'Withdrawn', voidedAt: '2026-12-15T02:00:00.000Z' }),
      ],
    });
    const html = render(createElement(SparesPicker, { ticketId: id }), client);
    expect(html).toContain('Spares used');
    expect(html).toContain('Name to be matched');
    expect(html).toContain('Sent to the stores');
    expect(html.match(/>Remove</g)?.length).toBe(2);
    expect(html).not.toContain('Withdrawn');
  });
});
