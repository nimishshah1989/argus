/* eslint-disable i18next/no-literal-string -- query keys only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CalendarRange } from '../../../ui/v2/domain/calendar-events.js';
import { SavedCopyNotice, ScreenStates, type Loaded } from '../../../ui/v2/screen-states.js';
import { useScreenModel } from '../data.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useKept } from '../kept.js';
import { LiveFrame, type LiveEntry } from '../live-frame.js';
import { useRefreshOnFigures } from '../refresh.js';
import { refreshCalendar } from './live.js';
import { createMover } from './move.js';
import { sendPmMove } from './send.js';
import type { PmCalendarModel, PmMoveRequest } from './model.js';
import { PmCalendarView } from './View.js';
import { usePmDoc } from './doc.js';

export const PM_CALENDAR_ENTRY: LiveEntry = {
  group: 'pm',
  section: 'pm',
  screen: 'pm-calendar',
};

const same = (a: CalendarRange | null, b: CalendarRange): boolean =>
  a !== null && a.from === b.from && a.to === b.to;

/**
 * The PM calendar at `/analytics/pm`, on the routes v1 read. The grid's six weeks are the query, the month on screen
 * stays while the next one comes, and a move is the planned PM date's own move (ADR 0148; `sendPmMove`, one key per
 * attempt, the server's refusal in its own words). A landed move reads the calendar, the tickets and the figures again, as v1
 * did, and the figures' 30-second refresh reads the calendar again too.
 */
export function PmCalendarPage() {
  const client = useQueryClient();
  const [range, setRange] = useState<CalendarRange | null>(null);
  const query = useMemo(() => ({ range }), [range]);
  const loaded = useScreenModel('pm-calendar', query);
  const { retry } = loaded;
  useRefreshOnFigures(() => refreshCalendar(client, retry));
  const model = useKept(loaded);
  const move = model?.words.move;
  // One mover holds one idempotency key per attempt; it is rebuilt only when its words change, never on a refresh.
  const mover = useMemo(
    () => (move ? createMover(sendPmMove, move) : undefined),
    [move?.moved, move?.refused, move?.offline],
  );
  return (
    <PmCalendarFrame
      loaded={loaded}
      model={model}
      onRange={(next) => setRange((now) => (same(now, next) ? now : next))}
      onMove={
        mover &&
        (async (request) => {
          const line = await mover(request);
          await Promise.all([
            client.invalidateQueries({ queryKey: ['pm-calendar'] }),
            client.invalidateQueries({ queryKey: ['pm-dates'] }),
            client.invalidateQueries({ queryKey: ['tickets'] }),
            client.invalidateQueries({ queryKey: ['analytics-figures'] }),
          ]);
          retry();
          return line;
        })
      }
    />
  );
}

/** What the page draws for where its load stands: the calendar, or the state in the shell under the screen's title. */
export function PmCalendarFrame({
  loaded,
  model,
  onRange,
  onMove,
}: {
  loaded: Loaded<PmCalendarModel>;
  model: PmCalendarModel | undefined;
  onRange: (range: CalendarRange) => void;
  onMove: ((request: PmMoveRequest) => Promise<string>) | undefined;
}) {
  const { t } = useTranslation();
  // A refresh that failed after a good load leaves the last answer on screen, and says so.
  const stale = loaded.state === 'error' || loaded.state === 'offline';
  const title = t('pm.screen.calendar');
  const doc = usePmDoc();
  return (
    <LiveFrame
      notice={model && stale ? <SavedCopyNotice text={t('v2a.saved')} /> : null}
      entry={PM_CALENDAR_ENTRY}
    >
      {(nav) =>
        model && onMove ? (
          <PmCalendarView
            model={model}
            loading={loaded.state === 'loading'}
            nav={nav}
            title={title}
            onRange={onRange}
            onMove={onMove}
            doc={doc}
          />
        ) : (
          <EntityShell nav={nav} title={title}>
            <ScreenStates loaded={loaded}>{() => null}</ScreenStates>
          </EntityShell>
        )
      }
    </LiveFrame>
  );
}
