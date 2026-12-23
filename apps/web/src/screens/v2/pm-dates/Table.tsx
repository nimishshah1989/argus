/* eslint-disable i18next/no-literal-string -- entity kinds and tone keys only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import { TicketLink } from './TicketLink.js';
import type { PmOccurrenceStage } from '@uptimo/shared';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { MACHINE_DOWN, PHASE_ICON, PHASE_TONE, pastAllowed, pmPhase } from '../pm-phase.js';
import { daysBetween, dueIn, oftenOf, type PmDate } from './model.js';
import { bareCell } from '../cell-name.js';
import { shownRef } from '../ticket-ref.js';
import { PmPdfButton } from '../ticket/parts/PmSignoff.js';

/**
 * A stage's pill: the colour and icon of its phase (waiting, agreed, being worked, done, late), the same as the PM
 * calendar's, and always the stage's own word. A date past its last allowed day and not done reads late.
 */
/** The words for a stage. A job nobody has started reads as it does on its own page and in the lists. */
const stageKey = (stage: PmOccurrenceStage, job: string | undefined) => {
  if (stage !== 'in_progress' || job === undefined) return `pmdates.stage.${stage}` as const;
  if (job === 'open') return 'pmdates.stage.job_not_started' as const;
  return job === 'waiting'
    ? ('pmdates.stage.job_paused' as const)
    : ('pmdates.stage.job_started' as const);
};

export function StagePill({
  stage,
  late = false,
  down,
  job,
}: {
  stage: PmOccurrenceStage;
  late?: boolean;
  /** The machine's open breakdown: the date reads "Machine down", as on the calendar (Nimish 23 Dec). */
  down?: { ref: string } | undefined;
  /** The status of the date's job: a raised job reads "Not started" until somebody starts the work. */
  job?: string | undefined;
}) {
  const { t } = useTranslation();
  if (down) return <KeyPill text={t('pmdates.phase.down', { ref: down.ref })} {...MACHINE_DOWN} />;
  const phase = pmPhase(stage, late);
  const text = t(stageKey(stage, job));
  if (phase === null) return <KeyPill text={text} tone="neutral" />;
  return (
    <KeyPill
      text={
        phase === 'late' && stage !== 'missed'
          ? t('pmdates.phase.lateStage', { stage: text })
          : text
      }
      tone={PHASE_TONE[phase]}
      icon={PHASE_ICON[phase]}
    />
  );
}

/** "Tue 22 Dec" in the reader's language; the day string is a plant day, so it is read in UTC. */
export function useDayWords() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
}

function When({ item, today }: { item: PmDate; today: string }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const n = dueIn(item, today);
  const late = n < 0 && item.state !== 'done' && item.state !== 'cancelled';
  // ADR 0099: the day the plan's rule made it due, when the plan placed it on another day.
  const target = item.targetOn && item.targetOn !== item.plannedOn ? item.targetOn : null;
  return (
    <span className="v2-pmd-stack">
      <span>{day(item.plannedOn)}</span>
      {target ? (
        <span className="v2-sub">{t('pmdates.targetWas', { day: day(target) })}</span>
      ) : null}
      <span className={late ? 'v2-sub v2-pmd-late' : 'v2-sub'}>
        {n === 0
          ? t('pmdates.today')
          : n > 0
            ? t('pmdates.inDays', { n })
            : t('pmdates.daysAgo', { n: -n })}
      </span>
    </span>
  );
}

/** How often the plan comes round: its rhythm's name, with the exact interval under a named one. */
function Often({ intervalDays }: { intervalDays: number | null }) {
  const { t } = useTranslation();
  const often = oftenOf(intervalDays);
  const named = often.n !== null && often.key !== 'pmdates.often.days';
  return (
    <span className="v2-pmd-stack">
      <span>{t(often.key, { n: often.n })}</span>
      {named ? <span className="v2-sub">{t('pmdates.often.exact', { n: often.n })}</span> : null}
    </span>
  );
}

/** The machine's last PM done, and how long ago from the plant's today. */
function LastDone({ day, today }: { day: string | null; today: string }) {
  const { t } = useTranslation();
  const words = useDayWords();
  if (day === null) return <span className="v2-sub">{t('pmdates.neverDone')}</span>;
  const ago = daysBetween(day, today);
  return (
    <span className="v2-pmd-stack">
      <span>{words(day)}</span>
      <span className="v2-sub">
        {ago <= 0 ? t('pmdates.today') : t('pmdates.daysAgo', { n: ago })}
      </span>
    </span>
  );
}

/** The date's stage, then Bhavin's Machine shift and Routine marks when the date has them (ADR 0099). */
function StageCell({ item, today }: { item: PmDate; today: string }) {
  const { t } = useTranslation();
  const late = pastAllowed(item.plannedOn, item.toleranceDays, today);
  return (
    <span className="v2-pmd-pills">
      <StagePill stage={item.stage} late={late} down={item.machineDown} job={item.ticket?.status} />
      {item.machineShift ? <KeyPill text={t('pmdates.machineShift')} tone="neutral" /> : null}
      {item.routine ? <KeyPill text={t('pmdates.routine')} tone="neutral" /> : null}
    </span>
  );
}

/** The people on a date, or the word that nobody is yet. */
function PeopleCell({ item }: { item: PmDate }) {
  const { t } = useTranslation();
  if (item.assignments.length === 0) return <span className="v2-sub">{t('pmdates.nobody')}</span>;
  return (
    <span className="v2-pmd-pills">
      {item.assignments.map((a) => (
        <EntityChip
          key={a.personId}
          kind="person"
          id={a.personId}
          label={a.notFree ? t('pmdates.notFree', { name: a.name }) : a.name}
        />
      ))}
    </span>
  );
}

function Row({
  item,
  today,
  open,
  showPlan,
  onOpen,
}: {
  item: PmDate;
  today: string;
  open: boolean;
  /** False when every row has the same plan: the list says it once above the table instead. */
  showPlan: boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <tr data-opens="" aria-current={open ? 'true' : undefined}>
      <td>
        <When item={item} today={today} />
      </td>
      <th scope="row">
        <span className="v2-pmd-stack">
          <EntityChip kind="machine" id={item.machineId} label={item.machineCode} />
          {item.cell ? (
            <span className="v2-sub">{t('pmdates.inCell', { cell: bareCell(item.cell) })}</span>
          ) : null}
        </span>
      </th>
      {showPlan ? <td>{item.planTitle}</td> : null}
      <td>
        <Often intervalDays={item.intervalDays} />
      </td>
      <td>
        <LastDone day={item.lastDoneOn} today={today} />
      </td>
      <td>
        <StageCell item={item} today={today} />
      </td>
      <td>
        <PeopleCell item={item} />
      </td>
      <td>
        {item.ticket ? (
          <span className="v2-pmd-stack">
            <TicketLink id={item.ticket.id}>{shownRef(item.ticket.ref)}</TicketLink>
            {/* a done PM's report, straight from the list (Bhaven PM24) */}
            {item.stage === 'done' ? <PmPdfButton ticket={item.ticket} /> : null}
          </span>
        ) : null}
      </td>
      <td>
        <button type="button" className="v2-row-action" onClick={() => onOpen(item.id)}>
          {t('pmdates.open')}
        </button>
      </td>
    </tr>
  );
}

/** The dates of one list. Every row opens the date in the drawer, where its moves are. */
export function DatesTable({
  rows,
  today,
  openId,
  onOpen,
}: {
  rows: PmDate[];
  today: string;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (rows.length === 0) return <p className="v2-no-results">{t('pmdates.empty')}</p>;
  // The loaded workbook gives every machine the same plan name; a column repeating it on every row says nothing.
  const plan = rows[0]!.planTitle;
  const showPlan = rows.some((row) => row.planTitle !== plan);
  return (
    <>
      {showPlan ? null : <p className="v2-sub">{t('pmdates.onePlan', { plan })}</p>}
      <div className="v2-card v2-flush">
        <div className="v2-table-scroll">
          <table className="v2-table v2-pmd-table">
            <thead>
              <tr>
                <th scope="col">{t('pmdates.col.day')}</th>
                <th scope="col">{t('pmdates.col.machine')}</th>
                {showPlan ? <th scope="col">{t('pmdates.col.plan')}</th> : null}
                <th scope="col">{t('pmdates.col.often')}</th>
                <th scope="col">{t('pmdates.col.lastDone')}</th>
                <th scope="col">{t('pmdates.col.stage')}</th>
                <th scope="col">{t('pmdates.col.people')}</th>
                <th scope="col">{t('pmdates.col.job')}</th>
                <th scope="col">
                  <span className="v2-sr">{t('pmdates.open')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  today={today}
                  open={item.id === openId}
                  showPlan={showPlan}
                  onOpen={onOpen}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
