/**
 * A page's shape: ids, uuids, codes and dates become placeholders, so two tickets count as one kind of page and the
 * link check opens only a couple of each.
 */
export function shapeOf(url: string): string {
  const u = new URL(url, 'http://x');
  const seg = u.pathname
    .split('/')
    .map((s) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(s)
        ? ':uuid'
        : /^\d{4}-\d{2}(-\d{2})?$/.test(s)
          ? ':day'
          : /\d/.test(s) && s.length > 2 && !/^(a\d+|s\d+)-/.test(s)
            ? ':id'
            : s,
    )
    .join('/');
  const q = [...u.searchParams.entries()]
    .filter(([k]) => !['from', 'back', 'q', 'page', 'sort', 'dir', 'scroll'].includes(k))
    .map(([k, v]) => `${k}=${/\d{3,}|^[0-9a-f]{8}-|^\d{4}-\d{2}/.test(v) ? ':v' : v}`)
    .sort()
    .join('&');
  return q ? `${seg}?${q}` : seg;
}
