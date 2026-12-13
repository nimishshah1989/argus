import { describe, expect, it } from 'vitest';
import { describeFailure } from '../src/seed/pm-plans-load.js';

describe('seed:pm-plans failure line', () => {
  it('names a refused connection that has no message of its own', () => {
    const refused = (address: string) =>
      Object.assign(new Error(`connect ECONNREFUSED ${address}:15432`), { code: 'ECONNREFUSED' });
    const error = new AggregateError([refused('::1'), refused('127.0.0.1')], '');
    Object.assign(error, { code: 'ECONNREFUSED' });
    const line = describeFailure(error);
    expect(line).toContain('ECONNREFUSED ::1:15432');
    expect(line).toContain('is the tunnel open');
  });

  it('keeps an ordinary message as it is', () => {
    expect(describeFailure(new Error('pm-plans: no customer "x"; run seed:cosmos first'))).toBe(
      'pm-plans: no customer "x"; run seed:cosmos first',
    );
  });
});
