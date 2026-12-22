import type { Person } from '@uptimo/shared/config';
import { http, type Transport } from '../../../data/index.js';

/**
 * The people a settings form names (an owner, a person on duty, a person a ladder rule tells). `/api/v1/people` is
 * the admin's register and refuses a head, who may still edit these settings, so the pickers read `/config`'s people
 * and shape them as the `{ items }` page the generated form reads. Before this, a head's pickers were empty.
 */
const peopleFromConfig: Transport = async (path, init) => {
  const body = await http<{ people: Person[] }>(path, init);
  return { items: body.people };
};

export const peopleLookup = { key: 'people', path: '/api/v1/config', transport: peopleFromConfig };
