import i18n from 'i18next';
import type { ScreenEntry } from '../data.js';
import type { LogModel, LogQuery } from './model.js';

declare module '../data.js' {
  interface Screens {
    'breakdown-log': { params: LogQuery; model: LogModel };
  }
}

export const screen: ScreenEntry<'breakdown-log'> = {
  key: 'breakdown-log',
  provider: async (query, { client }) => {
    const [{ liveReply }, { liveLog }] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
    ]);
    return liveLog(
      await liveReply(client, ['breakdown-log'], { light: false }),
      query,
      i18n.t.bind(i18n),
    );
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? (query) => import('./source.js').then((m) => m.logFromWorkbook(query))
      : undefined,
};
