import { describe, expect, it } from 'vitest';
import { PATH_BINDINGS, SOURCES, fuzzConfig } from './fuzz-config.js';
import { openApiPath } from './openapi.js';
import { REPLY_SCHEMAS } from '../packages/shared/src/replies.js';

const paths = Object.keys(REPLY_SCHEMAS).map((key) => openApiPath(key.split(' ')[1]!).path);

describe('fuzz config', () => {
  it('writes dictionaries, body bindings and path bindings, and skips empty dictionaries', () => {
    const toml = fuzzConfig({ ticket: ['t1', 't2'], machine: ['m1'], file: [] });
    expect(toml).toContain('[dictionaries.ticket]\nvalues = ["t1", "t2"]');
    expect(toml).not.toContain('[dictionaries.file]');
    expect(toml).toContain('"body.machineId" = { dictionary = "machine", probability = 0.8 }');
    expect(toml).not.toContain('"body.personId"');
    expect(toml).toContain('include-path-regex = "^/api/v1/tickets/\\\\{id\\\\}"');
    expect(toml).not.toContain('"path.photoId"');
  });

  it('binds only dictionaries it can fill', () => {
    const names = new Set(SOURCES.map((s) => s.name));
    for (const b of PATH_BINDINGS)
      for (const d of Object.values(b.params)) expect(names.has(d), `${b.path} → ${d}`).toBe(true);
  });

  it('matches real paths only, and each binding names parameters its paths have', () => {
    for (const b of PATH_BINDINGS) {
      const re = new RegExp(b.path);
      const hits = paths.filter((p) => re.test(p));
      expect(hits.length, b.path).toBeGreaterThan(0);
      for (const p of hits)
        for (const param of Object.keys(b.params))
          expect(p.includes(`{${param}}`) || /\{(id|code)\}$/.test(p), `${p} lacks ${param}`).toBe(
            true,
          );
    }
  });
});
