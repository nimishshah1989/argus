import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Checked against caddy:2-alpine, 13 Dec 2026: every reply carried these headers, /assets/* the year-long cache.
describe('the Caddyfile headers', () => {
  const caddy = readFileSync(new URL('../infra/Caddyfile', import.meta.url), 'utf8');
  const lines = caddy.split('\n').map((line) => line.trim());

  it('sends browser protections and compresses replies for every path', () => {
    expect(caddy).toMatch(/^\s{2}encode zstd gzip$/m);
    for (const line of [
      'Strict-Transport-Security "max-age=31536000"',
      'X-Content-Type-Options "nosniff"',
      'X-Frame-Options "DENY"',
      'Referrer-Policy "strict-origin-when-cross-origin"',
    ])
      expect(lines).toContain(line);
  });

  it('caches only content-named /assets files that exist for long, and revalidates the rest', () => {
    expect(caddy).toMatch(/@hashed \{\s*path \/assets\/\*\s*file\s*\}/);
    expect(lines).toContain('header @hashed Cache-Control "public, max-age=31536000, immutable"');
    expect(caddy).toMatch(/@unhashed not \{\s*path \/assets\/\*\s*file\s*\}/);
    expect(lines).toContain('header @unhashed Cache-Control "no-cache"');
  });
});
