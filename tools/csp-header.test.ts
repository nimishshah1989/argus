import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// index.html carries the policy as a meta tag (so `pnpm dev` and a plain file server get it too); Caddy sends the same
// policy as a header with frame-ancestors added, which a meta policy cannot carry (ZAP: "no fallback" directive).
const html = readFileSync(new URL('../apps/web/index.html', import.meta.url), 'utf8');
const caddy = readFileSync(new URL('../infra/Caddyfile', import.meta.url), 'utf8');
const meta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1];
const header = /^\s*Content-Security-Policy "([^"]+)"$/m.exec(caddy)?.[1];

describe('the Content-Security-Policy header', () => {
  it('is the page policy with framing refused', () => {
    expect(meta).toBeDefined();
    expect(header).toBe(`${meta}; frame-ancestors 'none'`);
  });

  it('lets scripts load only from this site', () => {
    expect(header).toMatch(/(^|; )script-src 'self';/);
    expect(header).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
  });
});
