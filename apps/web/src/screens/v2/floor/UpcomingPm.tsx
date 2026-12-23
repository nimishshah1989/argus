import { useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmUpcomingReply } from '@uptimo/shared';
import { useOnline } from '../../../data/index.js';
import { viewState } from '../../../patterns/view-state.js';
import { Button } from '../../../ui/v2/button.js';
import {
  Actions,
  FieldLabel,
  FloorPanel,
  FloorStates,
  Line,
  MachineCard,
  SelectBox,
} from '../../../ui/v2/floor-kit.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { PHASE_ICON, PHASE_TONE, pmPhase, pmStageKey } from '../pm-phase.js';
import { AskForm, RequestList } from '../ticket/parts/PmRequests.js';
import { getUpcomingPm, UPCOMING_KEY } from '../ticket/parts/pm-requests-api.js';
import { TakeBack } from './TakeBack.js';
import { cellsOf, dueWords, inCell, splitUpcoming, type UpcomingPm } from './upcoming-model.js';

/** How many PMs show before "Show more": the finished ones under them stay in reach. */
const PAGE = 10;

const QUIET = 'neutral' as const;

/** "Fri, 25 Dec": the day first, as the plant writes it. A plant day, so it is read in UTC. */
const dayText = (day: string, language: string): string =>
  new Intl.DateTimeFormat(language === 'en' ? 'en-IN' : language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** One PM: the machine, its cell and day, its state, production's requests with their answers, and the button to ask. */
function PmCard({ item, today, ...on }: Phone & { item: UpcomingPm; today: string }) {
  const { t, i18n } = useTranslation();
  const due = dueWords(item, today);
  const phase = pmPhase(item.stage, false, item.jobStatus);
  const pill = phase ? { tone: PHASE_TONE[phase], icon: PHASE_ICON[phase] } : { tone: QUIET };
  const words = t(due.key, { day: dayText(due.day, i18n.language), n: due.n });
  return (
    <MachineCard
      code={item.machineCode}
      detail={[item.cell ?? t('pmreq.noCell'), words].join(' · ')}
      status={<KeyPill text={t(pmStageKey(item.stage, item.jobStatus))} {...pill} />}
    >
      <TakeBack handover={item.handover} {...on} />
      <RequestList item={item} timeZone={on.timeZone} />
      <AskForm item={item} />
    </MachineCard>
  );
}

function Cards({ items, reply, ...on }: UpcomingProps & { items: UpcomingPm[] }) {
  return (
    <ul className="v2-floor-list">
      {items.map((item) => (
        <li key={item.id}>
          <PmCard item={item} today={reply.today} {...on} />
        </li>
      ))}
    </ul>
  );
}

/** The plant's clock, and whether this phone is a shared one, which cannot sign. */
interface Phone {
  timeZone?: string;
  shared?: boolean;
}
interface UpcomingProps extends Phone {
  reply: PmUpcomingReply;
}

/**
 * The list itself: a cell to choose when the login has none of its own, the machines to take
 * back, the coming PMs, then the finished ones.
 */
export function UpcomingView(props: UpcomingProps): ReactNode {
  const { t } = useTranslation();
  const { reply } = props;
  const id = useId();
  const [cell, setCell] = useState('');
  const [shown, setShown] = useState(PAGE);
  const cells = reply.cell === null ? cellsOf(reply.items) : [];
  const asks = reply.items.some((item) => item.canAsk);
  const { take, ahead, ended } = splitUpcoming(inCell(reply.items, cell));
  return (
    <div className="flex flex-col gap-3">
      <Line quiet>{t(asks ? 'pmreq.sub' : 'pmreq.sub.read', { n: reply.days })}</Line>
      {cells.length > 1 ? (
        <div className="v2-floor-field-group">
          <FieldLabel htmlFor={id}>{t('pmreq.cell')}</FieldLabel>
          <SelectBox id={id} value={cell} onChange={(event) => setCell(event.target.value)}>
            <option value="">{t('pmreq.allCells')}</option>
            {cells.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </SelectBox>
        </div>
      ) : null}
      {take.length > 0 ? (
        <>
          <h3 className="v2-h3">{t('pmreq.take.title')}</h3>
          <Cards {...props} items={take} />
          <h3 className="v2-h3">{t('pmreq.next')}</h3>
        </>
      ) : null}
      <Cards {...props} items={ahead.slice(0, shown)} />
      {ahead.length > shown ? (
        <Actions>
          <Button onClick={() => setShown((n) => n + PAGE)}>
            {t('pmreq.more', { n: ahead.length - shown })}
          </Button>
        </Actions>
      ) : null}
      {ended.length > 0 ? (
        <>
          <h3 className="v2-h3">{t('pmreq.ended')}</h3>
          <Cards {...props} items={ended} />
        </>
      ) : null}
    </div>
  );
}

/** "Upcoming PM" on the Floor (ADR 0316, Bhaven's PM11), read live. `second`: under the PM jobs of a maintenance login. */
export function UpcomingPmPanel(props: Phone & { second?: boolean }): ReactNode {
  const { t } = useTranslation();
  const online = useOnline();
  const read = useQuery({ queryKey: UPCOMING_KEY, queryFn: getUpcomingPm });
  const state = viewState({
    online,
    hasData: read.data !== undefined,
    isEmpty: read.data?.items.length === 0,
    error: read.error,
  });
  return (
    <FloorPanel title={t('pmreq.upcoming')} quietOnline sync={!props.second}>
      {state === 'ready' ? (
        <UpcomingView reply={read.data!} timeZone={props.timeZone} shared={props.shared} />
      ) : (
        <FloorStates state={state} empty={t('pmreq.empty')} onRetry={() => void read.refetch()} />
      )}
    </FloorPanel>
  );
}
