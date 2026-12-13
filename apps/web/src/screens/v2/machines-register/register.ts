import type { ScreenEntry } from '../data.js';
import type { RegistersModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    'machines-register': { params: Record<string, never>; model: RegistersModel };
  }
}

export const screen: ScreenEntry<'machines-register'> = {
  key: 'machines-register',
  provider: async (_, { client }) => {
    const [{ liveReply, catalogue }, { registersModel }, { requireComputed }, moved, live] =
      await Promise.all([
        import('../figures/live.js'),
        import('./adapter.js'),
        import('../figures/computed.js'),
        import('../dashboard/moved.js'),
        import('../dashboard/live.js'),
      ]);
    const reply = await liveReply(client);
    requireComputed(reply, 'registers');
    // ADR 0078: the Dashboard's plant-wide figures moved here from Today, built from the same reply.
    const facts = await live.movedFacts(client, reply);
    return registersModel(reply, catalogue, moved.movedModel(facts, catalogue));
  },
};
