/* eslint-disable i18next/no-literal-string -- class names, keys and route ids only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBrand, getMe } from '../../../api.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { usePmDoc } from '../pm-calendar/doc.js';
import { HeatMatrix } from '../../../ui/v2/domain/heat-matrix.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { LIST_KEY, listPmDates } from './api.js';
import { readPmCompliance, type PmComplianceView } from '../../analytics/pm-calendar-view.js';
import { analyticsFiguresQuery } from '../../../analytics-figures.js';
import { figureOf } from '../printed-page/printed.js';
import { complianceTiles } from './compliance.js';
import { PmDateDetail } from './Detail.js';
import { canReadPmFigures } from '@uptimo/domain/pm-lifecycle';
import { PmResults } from './Results.js';
import { DateLists, useInPageLinks } from './Lists.js';
import { useDayWords } from './Table.js';
import type { Translate } from '../figures/read.js';
import { actorOf, countsOf, figuresOf, loadMatrix } from './model.js';
import { canAnalytics, type ActorContext } from '@uptimo/domain';
import type { PmOccurrenceListReply } from '@uptimo/shared';
import './pm-dates.css';

export const PM_DATES_PATH = '/analytics/pm-dates';

/** The engine's PM compliance figure, for a login that reads the figures; nothing for anyone else. */
function useCompliance(actor: ActorContext | null): PmComplianceView | null {
  // The very read the PM calendar makes (same key, same years of data), so both pages show one number at one moment
  // (23 Dec check: a cache of its own let this page lag the calendar).
  const reply = useQuery({
    queryKey: analyticsFiguresQuery.queryKey,
    queryFn: analyticsFiguresQuery.queryFn,
    enabled: actor !== null && canAnalytics(actor),
    retry: false,
  });
  const figure = reply.data ? figureOf(reply.data, 'pm-compliance') : undefined;
  return figure ? readPmCompliance(figure.value) : null;
}

/** The numbers first (two compliance tiles, then four tiles that open their list), then where the load piles up over six weeks. */
function Headline({ reply }: { reply: PmOccurrenceListReply }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const tr = t as unknown as Translate;
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const compliance = useCompliance(useMemo(() => (me ? actorOf(me) : null), [me]));
  return (
    <>
      <div className="v2-tile-set">
        {[...complianceTiles(compliance, tr), ...figuresOf(reply, tr)].map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </div>
      <HeatMatrix
        matrix={loadMatrix(reply.items, reply.today, tr, day)}
        words={{ low: t('pmdates.load.low'), high: t('pmdates.load.high') }}
      />
    </>
  );
}

/** The screen inside the shell: headline, the lists, and the rows of the chosen one. */
export function PmDatesView({
  reply,
  actor,
  onOpen,
  openId,
}: {
  reply: PmOccurrenceListReply;
  actor: ActorContext;
  onOpen: (id: string) => void;
  openId: string | null;
}) {
  const { t } = useTranslation();
  const scope = useMemo(
    () => ({ actor, today: reply.today, noticeDays: reply.noticeDays }),
    [reply, actor],
  );
  const counts = useMemo(() => countsOf(reply.items, scope), [reply, scope]);
  const inPage = useInPageLinks();
  return (
    <div className="v2-crud v2-pmd" onClickCapture={inPage}>
      <Headline reply={reply} />
      {reply.items.length === 0 ? <Notice tone="plan" title={t('pmdates.none')} /> : null}
      <DateLists
        items={reply.items}
        scope={scope}
        counts={counts}
        openId={openId}
        onOpen={onOpen}
      />
      {canReadPmFigures(actor) ? (
        <PmResults
          today={reply.today}
          canOpen={(id) => reply.items.some((item) => item.id === id)}
          downOf={(id) => reply.items.find((item) => item.id === id)?.machineDown}
          onOpen={onOpen}
        />
      ) : null}
    </div>
  );
}

/** The drawer for the open date, once the list and the login are known. */
export function useDateDrawer(
  openId: string | null,
  close: () => void,
  reply: PmOccurrenceListReply | undefined,
  actor: ActorContext | null,
): DrawerSpec | null {
  const { t } = useTranslation();
  const open = openId ? reply?.items.find((item) => item.id === openId) : undefined;
  if (!open || !reply || !actor) return null;
  return {
    id: `pm-date:${open.id}`,
    label: t('pmdates.drawer', { machine: open.machineCode, plan: open.planTitle }),
    onClose: close,
    content: <PmDateDetail item={open} reply={reply} actor={actor} />,
  };
}

/** The route (`/analytics/pm-dates`): the planned PM dates in the v2 shell, beside the PM calendar. */
export function PmDatesRoute() {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const list = useQuery({ queryKey: LIST_KEY, queryFn: listPmDates, refetchInterval: 60_000 });
  const [openId, setOpenId] = useState<string | null>(null);
  const nav = useNav('pm', me?.role);
  const actor = useMemo(() => (me ? actorOf(me) : null), [me]);
  const reply = list.data;
  const drawer = useDateDrawer(openId, () => setOpenId(null), reply, actor);
  const doc = usePmDoc();
  let body = <Skeleton blocks={4} />;
  if (list.isError) body = <ErrorState onRetry={() => void list.refetch()} />;
  else if (reply && actor)
    body = (
      <PmDatesView
        reply={reply}
        actor={actor}
        openId={openId}
        onOpen={(id) => setOpenId((now) => (now === id ? null : id))}
      />
    );
  return (
    <WhoContext.Provider
      value={{ role: me?.role, company: brand || t('analytics.title'), section: 'pm' }}
    >
      <ChromeContext.Provider value={<QuestionTabs pathname={PM_DATES_PATH} />}>
        <EntityShell nav={nav} title={t('pmdates.title')} drawer={drawer}>
          {doc.bar}
          {body}
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
