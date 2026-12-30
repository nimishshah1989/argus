import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { Sheet } from '@uptimo/shared/xlsx';
import { getConfig } from '../../../api.js';
import { analyticsFigurePartQuery } from '../../../analytics-figures.js';
import { SavedCopyNotice, ScreenStates, type Loaded } from '../../../ui/v2/screen-states.js';
import { useScreenModel } from '../data.js';
import { AddBreakdownAction } from '../breakdown-add/AddLink.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useKept } from '../kept.js';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { LiveFrame, type LiveEntry } from '../live-frame.js';
import { useRefreshOnFigures } from '../refresh.js';
import { everyMatchOf, logOf, typeCounts, typesInLog } from './live.js';
import { choiceGroups, GroupChoice } from './GroupChoice.js';
import { pulseOf, type LogPulse } from './pulse.js';
import { ALL_GROUPS, EMPTY_QUERY, type LogModel, type LogQuery } from './model.js';
import { logSheets } from './sweep.js';
import { BreakdownLogView } from './View.js';
import { useLogDoc } from './doc.js';

export const BREAKDOWN_LOG_ENTRY: LiveEntry = {
  group: 'breakdowns',
  section: 'problems',
  screen: 'breakdown-log',
};

/**
 * The Breakdown Log at `/analytics/breakdowns`, on the engine's figures the way v1 read them: every search, sort, filter
 * and page asks the seam for one page, the page on screen stays while the next comes, and the figures are read again
 * every 30 seconds as v1's were. The export writes the whole narrowed log from the same reply.
 */
const firstPage = (q: LogQuery): LogQuery => ({ ...q, page: 1 });

export function BreakdownLogPage() {
  const client = useQueryClient();
  // Back to the log finds its search, filters and sort again, from the first page (Bhaven's review row 40).
  const [query, setQuery] = useKeptState<LogQuery>(EMPTY_QUERY, 'breakdown-log', firstPage);
  const loaded = useScreenModel('breakdown-log', query);
  useRefreshOnFigures(loaded.retry);
  const kept = useKept(loaded);
  // The log is the screen's one figure, read on its own (ADR 0262).
  const reply = client.getQueryData<FiguresReply>(
    analyticsFigurePartQuery('breakdown-log').queryKey,
  );
  // Every category of the plant is offered, with breakdowns or not, so the choice is always found (review row 57).
  const segments = useQuery({ queryKey: ['config'], queryFn: getConfig }).data?.segments;
  const groups = useMemo(
    () => choiceGroups(segments ?? [], reply ? typesInLog(reply, i18n.t.bind(i18n)) : []),
    [segments, reply],
  );
  // Each tab says how many rows it holds, as the old log's did; the types add up to All (Bhaven's video, 30 Dec).
  const groupCounts = useMemo(
    () => (reply ? typeCounts(reply, i18n.t.bind(i18n)) : undefined),
    [reply],
  );
  const model = useMemo(
    () => (kept ? { ...kept, groups, groupCounts } : kept),
    [kept, groups, groupCounts],
  );
  const doc = useLogDoc();
  // The sheet is named by the document's title, as the old export's "Breakdown History" sheet (row 51).
  // Built when Download Excel is pressed: the whole narrowed log is thousands of rows, too much for every draw.
  const sheets = useCallback(
    () =>
      reply && model
        ? logSheets(everyMatchOf(reply, query, i18n.t.bind(i18n)), model.words).map((s) => ({
            ...s,
            name: doc.title,
          }))
        : [],
    [reply, query, model, doc.title],
  );
  // The pulse is the whole log's, so it is read once per figures reply, not once per page asked.
  // One category's log at a time (Bhaven's review row 57): the cards and chart follow the category chosen.
  const group = query.group;
  const pulse = useMemo(
    () => (reply ? pulseOf(logOf(reply, { group }, i18n.t.bind(i18n))) : null),
    [reply, group],
  );
  return (
    <BreakdownLogFrame
      loaded={loaded}
      model={model}
      onQuery={setQuery}
      sheets={sheets}
      pulse={pulse}
      doc={doc}
      choice={{ groups, value: query.group, counts: groupCounts }}
    />
  );
}

/** The machine types offered, the one chosen and each one's rows (rows 57; Bhaven's video, 30 Dec). */
type Choice = {
  groups: readonly string[];
  value: string | undefined;
  counts?: Readonly<Record<string, number>>;
};

/** What the page draws for where its load stands: the log, or the state in the shell under the screen's title. */
export function BreakdownLogFrame({
  loaded,
  model,
  onQuery,
  sheets,
  pulse,
  doc,
  choice,
}: {
  loaded: Loaded<LogModel>;
  model: LogModel | undefined;
  onQuery: (query: LogQuery) => void;
  sheets: Sheet[] | (() => Sheet[]);
  pulse?: LogPulse | null;
  /** The document bar and number (row 51); absent in the gallery. */
  doc?: { bar: React.ReactNode; formNo: string };
  /** The machine categories and the one chosen, so a category with no breakdown can still be left (row 57). */
  choice?: Choice;
}) {
  const { t } = useTranslation();
  // A refresh that failed after a good load leaves the last answer on screen, and says so.
  const stale = loaded.state === 'error' || loaded.state === 'offline';
  const title = t('analytics.screen.breakdown-log');
  return (
    <LiveFrame
      notice={model && stale ? <SavedCopyNotice text={t('v2a.saved')} /> : null}
      entry={BREAKDOWN_LOG_ENTRY}
    >
      {(nav) =>
        model ? (
          <BreakdownLogView
            model={model}
            loading={loaded.state === 'loading'}
            nav={nav}
            title={title}
            onQuery={onQuery}
            sheets={sheets}
            pulse={pulse}
            doc={doc}
          />
        ) : (
          <EmptyLog
            nav={nav}
            title={title}
            loaded={loaded}
            onQuery={onQuery}
            doc={doc}
            choice={choice}
          />
        )
      }
    </LiveFrame>
  );
}

/** The log with no row: the document head, the category choice, and a hand entry (rows 51, 57, 58). */
function EmptyLog({
  nav,
  title,
  loaded,
  onQuery,
  doc,
  choice,
}: {
  nav: React.ComponentProps<typeof EntityShell>['nav'];
  title: string;
  loaded: Loaded<LogModel>;
  onQuery: (query: LogQuery) => void;
  doc?: { bar: React.ReactNode; formNo: string };
  choice?: Choice;
}) {
  const { t } = useTranslation();
  const emptyText =
    choice?.value && choice.value !== ALL_GROUPS
      ? t('bdReview.group.empty', { group: choice.value })
      : t('analytics.log.empty');
  return (
    <EntityShell nav={nav} title={title}>
      {/* The document head stands on an empty log too (row 51). */}
      {doc?.bar}
      {choice ? (
        <GroupChoice
          groups={choice.groups}
          value={choice.value}
          onQuery={onQuery}
          counts={choice.counts}
        />
      ) : null}
      {/* An empty log is where a hand entry is most wanted (Bhaven's review row 58). */}
      {loaded.state === 'empty' ? <AddBreakdownAction /> : null}
      <ScreenStates loaded={loaded} emptyText={emptyText}>
        {() => null}
      </ScreenStates>
    </EntityShell>
  );
}
