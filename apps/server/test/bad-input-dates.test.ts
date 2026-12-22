import { describe, expect, it } from 'vitest';

import { badTextStatus, isBadTextInput } from '../src/kernel/index.js';

const pgError = (code: string) => Object.assign(new Error('pg'), { code });

describe('dates Postgres cannot hold are bad input, not a server error', () => {
  it('treats a bad datetime, an out-of-range field and an out-of-range offset as bad input', () => {
    for (const code of ['22007', '22008', '22009'])
      expect(isBadTextInput(pgError(code))).toBe(true);
  });

  it('answers 422 for a bad date in the query of a route with a uuid id', () => {
    expect(isBadTextInput(pgError('22009'))).toBe(true);
    expect(badTextStatus({})).toBe(422);
  });

  it('leaves other data errors alone', () => {
    expect(isBadTextInput(pgError('22012'))).toBe(false);
  });
});
