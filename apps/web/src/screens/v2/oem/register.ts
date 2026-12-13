import type { ScreenEntry } from '../data.js';
import type { OemModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    oem: { params: Record<string, never>; model: OemModel };
  }
}

export const screen: ScreenEntry<'oem'> = {
  key: 'oem',
  provider: async (_, { client }) => {
    const [
      { liveReply, liveRole, catalogue },
      { oemModel },
      { requireComputed },
      { readsAnalytics },
    ] = await Promise.all([
      import('../figures/live.js'),
      import('./adapter.js'),
      import('../figures/computed.js'),
      import('../../../roles.js'),
    ]);
    const [reply, role] = await Promise.all([liveReply(client), liveRole(client)]);
    requireComputed(reply, 'oem-analytics');
    // The Why-Why roles decide a breakdown's cause (ADR 0051 A3); the server decides again on every save.
    const mayDecide = role !== undefined && readsAnalytics(role);
    return oemModel(reply, catalogue, { mayDecide });
  },
};
