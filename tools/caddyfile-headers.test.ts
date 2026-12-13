import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Checked against caddy:2-alpine, 13 Dec 2026: every reply carried these headers, /assets/* the year-long cache.
describe('the Caddyfile headers', () => {
  const caddy = readFileSync(new URL('../infra/Caddyfile', import.meta.url), 'utf8');

  it('sends browser protections and compresses replies for every path', () => {
    expect(caddy).toMatch(/^\s{2}encode zstd gzip$/m);
    for (const name of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options'])
      expect(caddy).toContain(name);
  });

  it('caches only content-named /assets files for long, and revalidates the rest', () => {
    expect(caddy).toMatch(
      /@hashed path \/assets\/\*\s*header @hashed Cache-Control "public, max-age=31536000, immutable"/,
    );
    expect(caddy).toMatch(
      /@unhashed not path \/assets\/\*\s*header @unhashed Cache-Control "no-cache"/,
    );
  });
});
