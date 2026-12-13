import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The session token lives in localStorage (apps/web/src/data/client.ts), so the Content-Security-Policy in
// apps/web/index.html is the XSS backstop. It is a meta tag (Caddy's X-Frame-Options DENY covers framing,
// which a meta policy cannot). The routes (signed out, admin, technician, operator, TV board) were checked for
// violations by hand against the built app on 13 Dec 2026; this test checks only the policy text and index.html.
const WEB = new URL('../apps/web/', import.meta.url);
const html = readFileSync(new URL('index.html', WEB), 'utf8');
const metas = [
  ...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/g),
];

function directives(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of metas[0]![1]!.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (!name) continue;
    // A browser enforces the first of a repeated directive, so a duplicate could hide a looser one.
    if (map.has(name)) throw new Error(`duplicate CSP directive: ${name}`);
    map.set(name, values);
  }
  return map;
}

describe('the Content-Security-Policy', () => {
  it('is one meta tag, ahead of every script', () => {
    expect(metas).toHaveLength(1);
    expect(html.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(
      html.indexOf('<script'),
    );
  });

  it('loads scripts from this site only, with nothing inline or eval', () => {
    const policy = directives();
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]);
  });

  it('talks, loads fonts, workers and the manifest from this site only', () => {
    const policy = directives();
    for (const name of ['connect-src', 'font-src', 'worker-src', 'manifest-src'])
      expect(policy.get(name), name).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
    // Inline styles only: the bottom sheet's scroll lock adds a <style>, ECharts tooltips carry style attributes.
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it('names no other origin anywhere', () => {
    expect(metas[0]![1]).not.toMatch(/https?:|\*|'unsafe-eval'|'strict-dynamic'/);
  });

  it('has no inline script in index.html; the before-paint code is public/head.js', () => {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const [, attrs, body] of scripts) {
      expect(attrs).toMatch(/\ssrc="\//);
      expect(body!.trim()).toBe('');
    }
    expect(html).toContain('<script src="/head.js"></script>');
    expect(existsSync(new URL('public/head.js', WEB))).toBe(true);
  });
});
