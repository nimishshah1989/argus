// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Shell, type HeaderLink } from './shell.js';

/**
 * The Shell's header links (ADR 0072 decision 5, wireframe S01): the Data checklist's "N records to fix" pill and the
 * Guide's "?" sit in the header, after the search and before the alerts bell, never in the rail.
 */
const nav = [{ id: 'today', label: 'Today', icon: 'today' as const, href: '/a', current: true }];
const search = [{ to: '/c', text: 'Reports', hint: 'Section', match: 'Reports' }];
const links: HeaderLink[] = [
  { id: 'checklist', label: '7 records to fix', href: '/check', kind: 'pill', tone: 'risk' },
  { id: 'guide', label: 'Guide', href: '/guide', kind: 'help' },
];
const header = (markup: string) =>
  markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
const rail = (markup: string) => markup.slice(markup.indexOf('<nav'), markup.indexOf('</nav>'));
const draw = (with_: readonly HeaderLink[] | undefined) =>
  renderToStaticMarkup(
    createElement(Shell, { nav, title: 'Dashboard', search, links: with_, children: 'x' }),
  );

describe('the header links', () => {
  it('draws the pill, then the "?", after the search, and not in the rail; no bell when nothing opens from it (review row 22)', () => {
    const out = header(draw(links));
    const at = (needle: string) => out.indexOf(needle);
    expect(at('aria-haspopup="dialog"')).toBeGreaterThan(0);
    expect(at('7 records to fix')).toBeGreaterThan(at('aria-haspopup="dialog"'));
    expect(at('href="/guide"')).toBeGreaterThan(at('7 records to fix'));
    expect(at('v2-alerts')).toBe(-1);
    expect(rail(draw(links))).not.toContain('href="/guide"');
    expect(rail(draw(links))).not.toContain('href="/check"');
  });

  it('gives the pill its tone, and a neutral pill when no tone is given', () => {
    expect(header(draw(links))).toMatch(
      /<a class="v2-header-link" href="\/check"><span class="v2-pill v2-pill-risk">7 records to fix<\/span><\/a>/,
    );
    const plain = draw([{ id: 'c', label: 'Data checklist', href: '/check', kind: 'pill' }]);
    expect(header(plain)).toContain('<span class="v2-pill v2-pill-neutral">Data checklist</span>');
  });

  it('draws the Guide as a round "?" that names itself to a screen reader', () => {
    expect(header(draw(links))).toMatch(
      /<a class="v2-icon-btn v2-header-link v2-header-help" href="\/guide" aria-label="Guide" title="Guide"><span aria-hidden="true">\?<\/span><\/a>/,
    );
  });

  it('marks the link to the page you are on', () => {
    const out = header(draw([{ ...links[1]!, current: true }]));
    expect(out).toMatch(/href="\/guide"[^>]*aria-current="page"/);
    expect(header(draw(links))).not.toContain('aria-current');
  });

  it('draws no link when none is given', () => {
    expect(header(draw(undefined))).not.toContain('v2-header-link');
    expect(header(draw([]))).not.toContain('v2-header-link');
  });
});
