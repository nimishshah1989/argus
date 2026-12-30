import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { extractText, getDocumentProxy } from 'unpdf';
import { specFieldOf, modelKey, type SpecKey } from '@uptimo/shared/machine-specs';

/**
 * The server's own check of every online value (ADR 0383, Nimish 30 Dec: "we cant afford to have any source less
 * data"): the page a value cites is fetched here, and the value is kept only when that page names the machine's model
 * and prints the figure with its unit. A page that will not load, a scanned PDF, or a figure with no unit: blank.
 */

/** A page larger than this is not read: a spec page or brochure is far smaller. */
export const MAX_PAGE_BYTES = 5_000_000;
const MAX_PDF_PAGES = 40;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

/** Addresses a public web page never has: the server's own network, its cloud's metadata service, loopback. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv6');

/** An IPv4 address written as IPv6 (`::ffff:10.0.0.1`) is checked as the IPv4 address it is. */
export function isPrivateAddress(address: string): boolean {
  const v4 = address.replace(/^::ffff:/i, '');
  if (isIP(v4) === 4) return PRIVATE.check(v4, 'ipv4');
  return isIP(address) === 6 ? PRIVATE.check(address, 'ipv6') : true;
}

/**
 * Resolves like the system does, then refuses a private address. It is the lookup of the very connection that is
 * made, so a name cannot resolve to a public address for a check and a private one for the request.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4);
    const list = addresses as LookupAddress[];
    const open = list.filter((a) => !isPrivateAddress(a.address));
    if (open.length === 0 || open.length !== list.length)
      return callback(new Error('private address'), '', 4);
    if ((options as { all?: boolean }).all) {
      (callback as unknown as (e: null, all: LookupAddress[]) => void)(null, open);
      return;
    }
    callback(null, open[0]!.address, open[0]!.family);
  });
};

export interface Fetched {
  status: number;
  type: string;
  location: string | null;
  body: Buffer;
}
export type PageFetch = (url: URL) => Promise<Fetched>;

/** One GET over HTTPS on port 443 to a public address, at most MAX_PAGE_BYTES, no redirect followed. */
export const httpsFetch: PageFetch = (url) =>
  new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        lookup: publicLookup,
        timeout: TIMEOUT_MS,
        headers: { accept: 'text/html,application/pdf,text/plain' },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_PAGE_BYTES) {
            req.destroy(new Error('too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            type: String(res.headers['content-type'] ?? '').toLowerCase(),
            location: typeof res.headers.location === 'string' ? res.headers.location : null,
            body: Buffer.concat(chunks),
          }),
        );
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });

/** A web address the server may open: HTTPS, the default port, a name (never a bare address). */
export function openable(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || (url.port !== '' && url.port !== '443')) return null;
  if (url.username || url.password || isIP(url.hostname.replace(/^\[|\]$/g, '')) !== 0) return null;
  return url;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: ' ',
  '#39': "'",
};

/** A web page's words: scripts, styles and tags dropped, a few entities decoded, white space squashed. */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, name: string) => ENTITIES[name] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function pdfText(bytes: Buffer): Promise<string | null> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PDF_PAGES) return null;
    const { text } = await extractText(pdf, { mergePages: true });
    const words = String(text).replace(/\s+/g, ' ').trim();
    // A scan has pages and no text: nothing on it can be checked.
    return words.length > 0 ? words : null;
  } catch {
    return null;
  }
}

/** The words of the page at `raw` (HTML, plain text or a PDF with text), following up to three redirects; else null. */
export async function pageText(
  raw: string,
  fetchPage: PageFetch = httpsFetch,
): Promise<string | null> {
  let url = openable(raw);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
    let page: Fetched;
    try {
      page = await fetchPage(url);
    } catch {
      return null;
    }
    if (page.status >= 300 && page.status < 400 && page.location) {
      url = openable(new URL(page.location, url).toString());
      continue;
    }
    if (page.status !== 200) return null;
    if (page.type.includes('application/pdf')) return pdfText(page.body);
    if (page.type.includes('text/html') || page.type.includes('text/plain'))
      return htmlText(page.body.toString('utf8'));
    return null;
  }
  return null;
}

/** The ways a page writes a spec's unit; tool count has no unit, so the words for a tool magazine stand in for it. */
const UNITS: Record<string, string> = {
  mm: 'mm|millimet(?:er|re)s?',
  kg: 'kgs?|kilograms?',
  rpm: 'rpm|r\\/min|min-1|min\\^-1|min⁻¹|1\\/min',
  kW: 'kw|kilowatts?',
  nos: 'tools?|pockets?|stations?|nos|pcs',
};

/** The digits of a figure as pages print them: 1250 as 1250, 1,250, 1.250 or 1 250; 7.5 as 7.5 or 7,5. */
function figure(value: number): string {
  const [whole, part] = String(value).split('.');
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, '[,. ]?');
  return part ? `${grouped}[.,]${part}0*` : `${grouped}(?:[.,]0+)?`;
}

/**
 * Whether `text` backs this value for this model: the page names the model (spelling as `modelKey` reads it, so
 * "VX 800" matches "VX-800"), and prints the figure next to its unit (within a few characters, either side, as tables
 * do). A text value (a spindle taper) must appear as written. A model of fewer than three characters is too short to
 * prove a page is about it.
 */
export function backs(text: string, model: string, key: SpecKey, value: number | string): boolean {
  const wanted = modelKey(model);
  if (wanted.length < 3 || !modelKey(text).includes(wanted)) return false;
  if (typeof value === 'string') return modelKey(text).includes(modelKey(value));
  const unit = UNITS[specFieldOf(key).unit];
  if (!unit) return false;
  const number = `(?<![\\d.,])${figure(value)}(?![\\d])`;
  const near = new RegExp(
    `${number}.{0,12}?\\b(?:${unit})\\b|\\b(?:${unit})\\b.{0,20}?${number}`,
    'gi',
  );
  const family = familyMentions(text, wanted);
  // ADR 0384 item 6: with a sister model on the page, the nearest model named before the figure must be this one.
  if (family.every((m) => m.exact)) return near.test(text);
  return [...text.matchAll(near)].some(
    (m) => family.filter((f) => f.at <= m.index).pop()?.exact === true,
  );
}

const SEP = '[\\s\\-._/\\\\]*';
const literal = (c: string): string => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Where a page names models of this one's family: the same letters, then a number (VF-2, VF-3, VF-2SS). Each mention
 * says whether it is this exact model, written any way ("VF 2", "vf2") but never inside a longer name. A model that
 * is not letters-then-number has no family to find.
 */
export function familyMentions(text: string, key: string): { at: number; exact: boolean }[] {
  const stem = /^[A-Z]+/.exec(key)?.[0] ?? '';
  if (stem.length < 2 || !/\d/.test(key.charAt(stem.length))) return [];
  const letters = [...stem].map(literal).join(SEP);
  const family = new RegExp(`(?<![A-Za-z0-9])${letters}${SEP}[0-9]`, 'gi');
  const exact = new RegExp(`^${[...key].map(literal).join(SEP)}(?![A-Za-z0-9])`, 'i');
  return [...text.matchAll(family)].map((m) => ({
    at: m.index,
    exact: exact.test(text.slice(m.index)),
  }));
}

/** Every value checked against its own page; a page is fetched once however many values cite it. */
export async function checkOnPages<T extends { key: SpecKey; value: number | string; url: string }>(
  found: readonly T[],
  model: string,
  fetchPage: PageFetch = httpsFetch,
): Promise<{ kept: T[]; dropped: number }> {
  const pages = new Map<string, Promise<string | null>>();
  const kept: T[] = [];
  for (const item of found) {
    // ADR 0384: the first value its page backs wins its spec; a later one is not even opened.
    if (kept.some((k) => k.key === item.key)) continue;
    if (!pages.has(item.url)) pages.set(item.url, pageText(item.url, fetchPage));
    const text = await pages.get(item.url)!;
    if (text !== null && backs(text, model, item.key, item.value)) kept.push(item);
  }
  return { kept, dropped: found.length - kept.length };
}
