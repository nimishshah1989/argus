import type { ScreenEntry } from '../data.js';
import type { MachineModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    /**
     * One machine's own page, by its id or code: the full page for a login that reads analytics, the work alone for
     * anyone else at the desk; nothing when neither the engine nor the plant's list has the machine.
     */
    machine: { params: { id: string }; model: MachineModel };
  }
}

export const screen: ScreenEntry<'machine'> = {
  key: 'machine',
  provider: async ({ id }, { client }) => {
    const [live, adapter, roles, { ApiError }] = await Promise.all([
      import('../figures/live.js'),
      import('./adapter.js'),
      import('../../../roles.js'),
      import('../../../data/index.js'),
    ]);
    const [role, config] = await Promise.all([live.liveRole(client), live.liveConfig(client)]);
    if (role === undefined || !roles.mayOpenDesk(role))
      throw new ApiError('forbidden', 'forbidden', undefined, 403);
    const machine = config.machines.find((m) => m.id === id || m.code === id);
    // The tickets are an extra: a read that fails says so in its own block, never takes the page with it.
    const [tickets, log] = await Promise.all([
      live.liveMachineTickets(client, machine?.id ?? id).catch(() => null),
      live.liveMachineLog(client, machine?.id ?? id).catch(() => null),
    ]);
    const facts = {
      param: id,
      machines: config.machines,
      people: config.people,
      tickets,
      log,
      timeZone: config.timeZone,
    };
    if (!roles.readsAnalytics(role))
      return adapter.machineWorkModel(facts, live.plantToday(config.timeZone), live.catalogue);
    return adapter.machinePageModel(await live.liveReply(client), facts, live.catalogue);
  },
};
