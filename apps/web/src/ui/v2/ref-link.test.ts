import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { inApp, RefLink } from './ref-link.js';

describe('a reference in a table cell', () => {
  it('opens a page of the app through the router, so the page it opens can come back here', () => {
    expect(inApp('/desk/t1')).toBe(true);
    expect(inApp('/analytics/machines/TC-06')).toBe(true);
  });

  it('leaves outside addresses and API downloads to the browser', () => {
    expect(inApp('https://example.com/x')).toBe(false);
    expect(inApp('//example.com/x')).toBe(false);
    expect(inApp('/api/v1/reports/x.pdf')).toBe(false);
  });

  it('draws the same link inside a router and outside one', () => {
    const link = createElement(RefLink, { href: '/desk/t1', children: 'BD-2581' });
    const inside = renderToStaticMarkup(createElement(MemoryRouter, null, link));
    expect(inside).toContain('href="/desk/t1"');
    expect(inside).toContain('class="v2-ref"');
    expect(renderToStaticMarkup(link)).toBe('<a class="v2-ref" href="/desk/t1">BD-2581</a>');
  });
});
