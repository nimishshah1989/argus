import type { ScreenEntry } from '../data.js';
import type { ExplorerModel } from './explorer.js';

declare module '../data.js' {
  interface Screens {
    'mttr-mtbf': { params: Record<string, never>; model: ExplorerModel };
  }
}

/** The Breakdown explorer (ADR 0072): MTTR and MTBF with BD % and PM, Category and cell and Shift KPIs folded in. */
export const screen: ScreenEntry<'mttr-mtbf'> = {
  key: 'mttr-mtbf',
  provider: async (_, { client }) => {
    const [{ liveReply, catalogue }, { explorerFromReply }, moved, live] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
      import('../dashboard/moved.js'),
      import('../dashboard/live.js'),
    ]);
    const reply = await liveReply(client);
    // ADR 0078: Where the time goes moved here from Today, built from the same reply.
    const facts = await live.movedFacts(client, reply);
    return explorerFromReply(reply, moved.movedModel(facts, catalogue));
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? () => import('./source.js').then((m) => m.explorerFromKey())
      : undefined,
};
