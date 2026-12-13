import { describe, expect, it } from 'vitest';
import { canSeeDiagnosis } from '../src/permissions.js';
import type { ActorContext } from '../src/types.js';

describe('canSeeDiagnosis (slice 72c)', () => {
  it('lets supervisors, heads, the plant head and admin see the AI diagnosis, and nobody else', () => {
    const roles: ActorContext['role'][] = [
      'operator',
      'technician',
      'supervisor',
      'head',
      'plant_head',
      'admin',
      'board',
    ];
    expect(roles.filter((role) => canSeeDiagnosis({ role }))).toEqual([
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
  });
});
