import type { Page, Request } from '@playwright/test';
import type { Control, State } from './types.js';

/**
 * Put into every page the link check opens. `__lcList` lists the pressable things in document order, each with a key
 * that finds the same one after a reload: tag, role, its words with numbers blanked (or, in a table row or a long
 * list, its column), the shape of its href, the box it sits in, and which of identical ones it is. `__lcState` says
 * what the page shows: the header title, the first heading, any open dialog, menu or drawer, and any error message.
 * A string, not a function: tsx would wrap a function in helpers the page does not have.
 */
export const PAGE_SCRIPT = `
globalThis.__name = (f) => f;
globalThis.__lcList = () => {
  const sel = 'a[href], button, [role="button"], [role="tab"], [role="link"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="switch"], [role="checkbox"], summary, [onclick], tr[tabindex], [data-href], input[type="checkbox"], input[type="radio"], select';
  const seen = new Map();
  const out = [];
  const regionOf = (el) => {
    const box = el.closest('section, article, [role="region"], [role="dialog"], .v2-card, table, nav, header, aside, form, .v2-sheet, .v2-pal, .v2-drawer');
    if (!box) return '';
    const label = box.getAttribute('aria-label');
    if (label) return label.trim().slice(0, 50);
    const h = box.querySelector('h1, h2, h3, h4, caption, legend, .v2-card-title');
    return ((h && h.textContent) || box.tagName).trim().replace(/\\s+/g, ' ').slice(0, 50);
  };
  for (const el of Array.from(document.querySelectorAll(sel))) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (!(r.width > 1 && r.height > 1 && st.visibility !== 'hidden' && st.display !== 'none')) continue;
    if (el.closest('[inert]')) continue;
    const outer = el.parentElement && el.parentElement.closest(sel);
    if (outer && (outer.tagName === 'A' || outer.tagName === 'BUTTON')) continue;
    let label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
    if (!label && el.tagName === 'INPUT') { const l = el.closest('label'); label = (l ? l.innerText : el.name || '').trim().slice(0, 80); }
    if (!label && el.tagName === 'SELECT') { const id = el.id; const l = id && document.querySelector('label[for="' + id + '"]'); label = (l ? l.innerText : el.name || 'select').trim().slice(0, 80); }
    const href = el.getAttribute('href');
    const region = regionOf(el);
    const role = el.getAttribute('role') || '';
    const blank = (s) => s.replace(/[\\d.,:]+/g, '#');
    // A card's heading names its machine or count ("TC-04 broke again 3 days after"): one card of a kind stands for the rest.
    const blankRegion = (s) => s.replace(/\\S*\\d\\S*/g, '#');
    const hrefShape = (href || '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':uuid').replace(/\\/[^/?&=]*\\d[^/?&=]*/g, '/:id').replace(/=[^&]*\\d[^&]*/g, '=:v');
    // A row of a table or a long list is one kind of control, whatever it says: its column and where it goes.
    const row = el.closest('tbody tr, [role="row"], li');
    const rowList = row && row.parentElement;
    const many = rowList && rowList.children.length > 3;
    let kind;
    if (many) {
      const cell = el.closest('td, th, [role="cell"], [role="gridcell"]');
      const col = cell && cell.parentElement ? Array.prototype.indexOf.call(cell.parentElement.children, cell) : -1;
      kind = el.tagName + '|' + role + '|row col ' + col + (href ? '' : ' ' + blank(label).slice(0, 20)) + '|' + hrefShape + '|' + blankRegion(region);
    } else {
      kind = el.tagName + '|' + role + '|' + blank(label) + '|' + hrefShape + '|' + blankRegion(region);
    }
    const base = kind;
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    out.push({
      el,
      c: {
        key: base + '#' + n,
        tag: el.tagName.toLowerCase(),
        role,
        label,
        href,
        region,
        shell: !!el.closest('header.v2-header, nav, .v2-rail, aside.v2-side, .v2-bottom-nav'),
        disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
        external: !!href && /^(https?:|tel:|mailto:|whatsapp:|intent:|sms:)/.test(href) && !href.startsWith(location.origin),
        expanded: el.getAttribute('aria-expanded') || el.getAttribute('aria-selected') || el.getAttribute('aria-pressed') || null,
      },
    });
  }
  return out;
};
globalThis.__lcState = () => {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], .v2-drawer, .v2-sheet, .v2-pal, dialog[open], [role="menu"], [role="listbox"]'))
    .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('[hidden]'));
  const dialog = dialogs.map((d) => {
    const hd = d.querySelector('h1, h2, h3, [id$="title"]');
    return (d.getAttribute('aria-label') || (hd && hd.textContent) || d.innerText.slice(0, 60)).trim().replace(/\\s+/g, ' ');
  }).join(' / ');
  const main = document.querySelector('main');
  const errorText = Array.from(document.querySelectorAll('[role="alert"], .v2-error, .v2-state-error, .v2-empty-error'))
    .filter((e) => e.getBoundingClientRect().width > 0)
    .map((e) => (e.textContent || '').trim()).filter((s) => s.length > 0).join(' | ').slice(0, 200);
  const t = document.querySelector('.v2-title, header h1');
  const h = main && main.querySelector('h1, h2');
  return {
    title: t ? t.textContent.trim() : '',
    h: h ? h.textContent.trim().replace(/\\s+/g, ' ').slice(0, 80) : '',
    dialog,
    errorText,
    // Words, size, and every pressed, selected, open or ticked state: a chip that only changes which one is on counts.
    fingerprint: document.body.innerText.length + ':' + document.body.innerHTML.length + ':' + document.body.innerText.slice(0, 4000) + ':' +
      Array.from(document.querySelectorAll('[aria-pressed], [aria-selected], [aria-expanded], [aria-current], input[type="checkbox"], input[type="radio"]'))
        .map((e) => (e.getAttribute('aria-pressed') || '') + (e.getAttribute('aria-selected') || '') + (e.getAttribute('aria-expanded') || '') + (e.getAttribute('aria-current') || '') + (e.checked ? 'x' : '')).join(''),
  };
};
`;

type Listed = { el: Element; c: Control };
type PageGlobals = { __lcList: () => Listed[]; __lcState: () => State };

export async function listControls(page: Page): Promise<Control[]> {
  return page.evaluate(() => (globalThis as unknown as PageGlobals).__lcList().map((x) => x.c));
}

export async function pageState(page: Page): Promise<State> {
  return page
    .evaluate(() => (globalThis as unknown as PageGlobals).__lcState())
    .catch(() => ({ title: '', h: '', dialog: '', errorText: '', fingerprint: '' }));
}

/** Presses the control with this key; false when it is not on the page. A select is pressed by choosing another option. */
export async function press(page: Page, key: string): Promise<boolean> {
  const handle = await page.evaluateHandle(
    (k: string) =>
      (globalThis as unknown as PageGlobals).__lcList().find((x) => x.c.key === k)?.el ?? null,
    key,
  );
  const el = handle.asElement();
  if (!el) return false;
  await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
  if ((await el.evaluate((x) => x.tagName)) === 'SELECT') {
    await el.evaluate((x) => {
      const s = x as HTMLSelectElement;
      if (s.options.length < 2) return;
      s.selectedIndex = s.selectedIndex === 1 ? 0 : 1;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return true;
  }
  try {
    await el.click({ timeout: 3000 });
  } catch {
    // Covered by a sticky bar or a toast: press it the way a keyboard would.
    await el.evaluate((x) => (x as HTMLElement).click());
  }
  return true;
}

/** Waits until the page has sent no API read for 400 ms (at most `max` ms). */
export async function settle(page: Page, pending: Set<Request>, max = 8000): Promise<void> {
  const t0 = Date.now();
  let quietSince = Date.now();
  while (Date.now() - t0 < max) {
    await page.waitForTimeout(100);
    if (pending.size > 0) quietSince = Date.now();
    else if (Date.now() - quietSince > 400) break;
  }
}
