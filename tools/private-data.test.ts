import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { privateData } from './private-data.js';

describe('privateData', () => {
  it('finds a file under the given root', () => {
    const root = mkdtempSync(join(tmpdir(), 'pd-'));
    writeFileSync(join(root, 'a.json'), '{}');
    expect(privateData('a.json', root)).toBe(join(root, 'a.json'));
  });
  it('throws with the fetch command when the file is missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'pd-'));
    expect(() => privateData('real/x.xlsx', root)).toThrow(/pnpm private-data:pull/);
  });
});
