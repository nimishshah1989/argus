import { describe, expect, it } from 'vitest';
import { createRedactor, firstNamesOf } from '../src/modules/identity/redact.js';

// Made-up records: a company can hold stand-in names such as "Person 12" until its people list is loaded. The word
// "person" then names nobody, and must not make our own instructions ("a maintenance person") read as a leak
// (Cosmos, 2 Jan 2027: every written manual answer was refused as redaction_failed).
const terms = {
  names: ['Person 12', 'Worker 3', 'Ravi Fake'],
  shortNames: [],
  usernames: [],
  phones: [],
  tenantName: 'Fake Works',
};

describe('stand-in names', () => {
  it('takes no first name from a stand-in such as "Person 12"', () => {
    expect(firstNamesOf(terms.names)).toEqual(['Ravi']);
  });

  it('does not flag ordinary words as a leak, and still flags a real first name', () => {
    const r = createRedactor(terms);
    expect(r.leaks('You help a maintenance person. A worker asked.')).toBe(false);
    expect(r.leaks('Ask Ravi about it.')).toBe(true);
    expect(r.leaks('Person 12 reported it.')).toBe(true);
  });
});
