/* eslint-disable i18next/no-literal-string -- routes only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBoardToday, getConfig, getCrew, getMe, getState } from '../../../api.js';
import { DeskTabBar } from '../desk/tab-bar.js';
import { errorMessage } from '../../../components/format.js';
import { useSyncStatus } from '../../../data/index.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { useSystemTheme } from '../../../ui/system-theme.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { EntityShell } from '../entity/EntityShell.js';
import { onDeskSide, useNav } from '../nav.js';
import { boardModel } from './adapter.js';
import { REFETCH_MS } from './model.js';
import { BoardView } from './View.js';

/** Not loaded yet, or failed (the refetch keeps trying every REFETCH_MS): kit skeletons, or the error and its text. */
function States({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return error ? (
    <>
      <ErrorState onRetry={onRetry} />
      <p className="board-sub">{errorMessage(error)}</p>
    </>
  ) : (
    <Skeleton blocks={2} />
  );
}

/**
 * `/desk/board` and `/desk/board?kiosk=1`: reads `/state`, `/config`, `/board/today` every REFETCH_MS. The browser
 * board sits in the v2 Shell (rail on the Desk); the wall TV keeps its own full-screen frame and is forced dark
 * (`useSystemTheme(tv)`). Either shows loading, error (refetch continues) or the board. `drawer`: a stop's ticket
 * open beside the board (the Desk's `DeskRoute` passes it, ADR 0056 point 4).
 */
export function BoardPage({ drawer = null }: { drawer?: DrawerSpec | null }): ReactNode {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const tv = params.get('kiosk') === '1';
  useSystemTheme(tv);
  const offline = useSyncStatus() === 'offline';
  const live = { staleTime: REFETCH_MS, refetchInterval: REFETCH_MS };
  const state = useQuery({ queryKey: ['state'], queryFn: getState, ...live });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig, ...live });
  // A refused or failed day score leaves the tiles on a dash; the board stays up.
  const today = useQuery({ queryKey: ['board-today'], queryFn: getBoardToday, ...live });
  // Row 88: who is on each machine; a refused or failed read leaves the leads alone.
  const crew = useQuery({ queryKey: ['crew'], queryFn: getCrew, enabled: !tv, ...live });
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: !tv }).data?.user;
  const role = me?.role;
  const nav = onDeskSide(useNav('today', role));
  const model =
    state.data && config.data
      ? boardModel(
          { state: state.data, config: config.data, today: today.data, tv, crew: crew.data?.items },
          t,
        )
      : null;
  const retry = () => {
    void state.refetch();
    void config.refetch();
  };
  const states = <States error={state.error ?? config.error} onRetry={retry} />;
  if (tv)
    return model ? (
      <BoardView model={model} offline={offline} />
    ) : (
      <main className="board-tv v2-app flex h-dvh flex-col gap-6 p-8">
        <h1 className="sr-only">{t('board.title')}</h1>
        {states}
      </main>
    );
  return (
    <EntityShell nav={nav} title={t('board.title')} drawer={drawer}>
      {model ? (
        <BoardView model={model} offline={offline} tabs={<DeskTabBar current="live" />} />
      ) : (
        states
      )}
    </EntityShell>
  );
}
