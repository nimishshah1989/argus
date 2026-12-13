import type { ScreenEntry } from '../data.js';
import type { ExplorerModel } from './explorer.js';

declare module '../data.js' {
  interface Screens {
    'mttr-mtbf': { params: Record<string, never>; model: ExplorerModel };
  }
}

/** The Breakdown explorer (ADR 0069): MTTR and MTBF with BD % and PM, Category and cell and Shift KPIs folded in. */
export const screen: ScreenEntry<'mttr-mtbf'> = {
  key: 'mttr-mtbf',
  provider: async (_, { client }) => {
    const [{ liveReply }, { explorerFromReply }] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
    ]);
    return explorerFromReply(await liveReply(client));
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? () => import('./source.js').then((m) => m.explorerFromKey())
      : undefined,
};
