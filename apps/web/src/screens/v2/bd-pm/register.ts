import type { ScreenEntry } from '../data.js';
import type { BdPmModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    'bd-pm': { params: Record<string, never>; model: BdPmModel };
  }
}

export const screen: ScreenEntry<'bd-pm'> = {
  key: 'bd-pm',
  provider: async (_, { client }) => {
    const [{ liveReply }, { bdPmFromReply }] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
    ]);
    return bdPmFromReply(await liveReply(client));
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? () => import('./source.js').then((m) => m.bdPmModelFromKey())
      : undefined,
};
