/* eslint-disable i18next/no-literal-string -- column keys, ids and class names only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ActorContext } from '@uptimo/domain';
import type { PmOccurrenceListReply } from '@uptimo/shared';
import type { PmDayReply } from '@uptimo/shared/pm-day';
import { addDays } from '@uptimo/shared';
import { getBrand, getMe } from '../../../api.js';
import { ApiError } from '../../../data/index.js';
import { Button, PageActions } from '../../../ui/v2/button.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Row } from '../../../ui/v2/row.js';
import { ErrorState, RefusedState, Skeleton } from '../../../ui/v2/screen-states.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { LIST_KEY, listPmDates } from '../pm-dates/api.js';
import { actorOf } from '../pm-dates/model.js';
import { useDayWords } from '../pm-dates/Table.js';
import { useDateDrawer } from '../pm-dates/View.js';
import { QuestionTabs } from '../section-tabs.js';
import { getPmDay, pmDayKey } from './api.js';
import { DayTable } from './DayTable.js';
import {
  dayTiles,
  hoursText,
  isDay,
  isOpen,
  movable,
  PLANNED_WORK,
  pmDayHref,
  SECTION,
  staffable,
  type T,
  wayBack,
} from './model.js';
import { PeopleHours } from './People.js';
import { PutPm } from './PutPm.js';
import './pm-day.css';

/**
 * One day of the PM calendar as a page (ADR 0317, Bhaven's PM32): every PM of the day with its machine, people, type
 * and estimated time, each person's hours against them, and the free time a PM can be put into.
 */

function useT(): T {
  const { t } = useTranslation();
  return (key, values) => (values ? t(key, values) : t(key));
}

/** Where the working hours come from, so nobody reads the plant's shift as a person's own hours. */
function hoursNote(reply: PmDayReply, t: T): string {
  if (reply.hoursFrom !== 'shift') return t(`pmday.sub.${reply.hoursFrom}`);
  const shift = reply.people.find((person) => person.minutes !== null)?.minutes ?? 0;
  return t('pmday.sub.shift', { hours: hoursText(shift) });
}

/** The page's head: the day before, the day after, any day, and the way back to the calendar. */
function DayActions({
  day,
  note,
  role,
}: {
  day: string;
  note: string | null;
  role: string | undefined;
}) {
  const t = useT();
  const navigate = useNavigate();
  const back = wayBack(role);
  const go = (to: string) => isDay(to) && navigate(pmDayHref(to));
  return (
    <PageActions context={note ? <p className="v2-sub">{note}</p> : null}>
      <Button small onClick={() => go(addDays(day, -1))}>
        {t('pmday.before')}
      </Button>
      <DateField label={t('pmday.goTo')} value={day} onChange={go} />
      <Button small onClick={() => go(addDays(day, 1))}>
        {t('pmday.after')}
      </Button>
      <Link className="v2-btn" to={back.to}>
        {t(back.label)}
      </Link>
    </PageActions>
  );
}

/** The day itself, once its PMs, the PM dates and the login are known. */
function DayBody({
  reply,
  dates,
  actor,
  onOpen,
}: {
  reply: PmDayReply;
  dates: PmOccurrenceListReply;
  actor: ActorContext;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const dayText = useDayWords();
  const { day, today } = reply;
  const open = isOpen(reply);
  const at = { day, today };
  return (
    <div className="v2-pday">
      {reply.workingDay ? null : <Notice tone="neutral" title={t('pmday.sunday')} />}
      <Row cols={4}>
        {dayTiles(reply, t).map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </Row>
      <section id={SECTION.list}>
        <DayTable
          reply={reply}
          t={t}
          known={(id) => dates.items.some((item) => item.id === id)}
          onOpen={onOpen}
        />
      </section>
      {open ? (
        <PutPm
          key={day}
          day={day}
          dayText={dayText}
          actor={actor}
          moves={movable(dates.items, actor, at)}
          onDay={new Set(reply.items.map((item) => item.machineId))}
          t={t}
        />
      ) : null}
      <section id={SECTION.people}>
        <PeopleHours reply={reply} dates={open ? staffable(dates.items, actor, at) : []} t={t} />
      </section>
    </div>
  );
}

/** The day's own read and the PM dates it can be changed with; an address with no real day opens today. */
function useDay(asked: string | undefined) {
  const list = useQuery({ queryKey: LIST_KEY, queryFn: listPmDates });
  const day = isDay(asked) ? asked : list.data?.today;
  const read = useQuery({
    queryKey: pmDayKey(day ?? ''),
    queryFn: () => getPmDay(day ?? ''),
    enabled: day !== undefined,
  });
  const failed = [read, list].filter((query) => query.isError);
  const retry =
    failed.length > 0 ? () => failed.forEach((query) => void query.refetch()) : undefined;
  const refused = failed.some(({ error }) => error instanceof ApiError && error.status === 403);
  return { day, reply: read.data, dates: list.data, retry, refused };
}

/** "Mon, 28 Dec: PMs": the day comes first, so a phone's narrow head never cuts it. */
function useTitle(day: string | undefined): string {
  const t = useT();
  const dayText = useDayWords();
  return t('pmday.title', { day: day ? dayText(day) : '' });
}

/** The login reading the page, and its company's name. */
function useReader() {
  const t = useT();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const actor = useMemo(() => (me ? actorOf(me) : null), [me]);
  return { role: me?.role, actor, company: brand || t('analytics.title') };
}

/** The route (`/analytics/pm-day/:day`), beside the PM calendar. */
export function PmDayRoute() {
  const t = useT();
  const { day, reply, dates, retry, refused } = useDay(useParams().day);
  const { role, actor, company } = useReader();
  const [openId, setOpenId] = useState<string | null>(null);
  const drawer = useDateDrawer(openId, () => setOpenId(null), dates, actor);
  const nav = useNav('pm', role);
  const title = useTitle(day);
  let body = <Skeleton blocks={4} />;
  if (refused) body = <RefusedState />;
  else if (retry) body = <ErrorState onRetry={retry} />;
  else if (reply && dates && actor)
    body = <DayBody reply={reply} dates={dates} actor={actor} onOpen={setOpenId} />;
  return (
    <WhoContext.Provider value={{ role, company, section: 'pm' }}>
      <ChromeContext.Provider value={<QuestionTabs pathname={PLANNED_WORK} />}>
        <EntityShell nav={nav} title={title} drawer={drawer}>
          {day && !refused ? (
            <DayActions day={day} note={reply ? hoursNote(reply, t) : null} role={role} />
          ) : null}
          {body}
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
