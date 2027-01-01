/* eslint-disable i18next/no-literal-string -- ids, routes, tones and action names only; every visible word goes through t() */
import { useId, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { PlantTaskItem, TaskCheck } from '@uptimo/shared';
import type { Config } from '../../../api.js';
import { formatTime } from '../../../components/format.js';
import { useCommand } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { SpeakToFill } from '../../../ui/v2/speak-field.js';
import { useSpeechService } from '../../../data/index.js';
import { TicketPhotos } from '../ticket-photos/Photos.js';
import { answerChecks, TASKS_KEY } from './api.js';
import { categoryLabel, doneBlocker } from './model.js';
import { CategoryPill, RepeatMark, TaskStatus } from './parts.js';

const OPEN = new Set(['open', 'working', 'waiting']);

/** One checklist point with OK / Not OK, and who answered it when. Locked once the task has ended. */
function CheckRow({
  check,
  names,
  locked,
  busy,
  onAnswer,
}: {
  check: TaskCheck;
  names: Record<string, string>;
  locked: boolean;
  busy: boolean;
  onAnswer: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const by = check.by ? names[check.by] : undefined;
  return (
    <li className="v2-ptask-check" data-ok={check.ok ?? undefined}>
      <span>
        {check.label}
        {by && check.at ? (
          <span className="v2-ptask-check-by">
            {t('ptask.check.by', { name: by, time: formatTime(check.at) })}
          </span>
        ) : null}
      </span>
      <span className="v2-segmented" role="group" aria-label={check.label}>
        <button
          type="button"
          aria-pressed={check.ok === true}
          disabled={locked || busy}
          onClick={() => onAnswer(true)}
        >
          {t('ptask.check.ok')}
        </button>
        <button
          type="button"
          aria-pressed={check.ok === false}
          disabled={locked || busy}
          onClick={() => onAnswer(false)}
        >
          {t('ptask.check.notOk')}
        </button>
      </span>
    </li>
  );
}

/** A note on the task as it is worked (typed, or spoken with Speak to fill), kept on its history as an update. */
function NoteBox({
  onSave,
  pending,
}: {
  onSave: (text: string) => Promise<boolean>;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const speech = useSpeechService('action');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);
  // Two task cards on one page (the Floor's list) each need their own note box id.
  const id = useId();
  return (
    <div className="v2-stack v2-ticket-gap-sm">
      <label className="v2-floor-label" htmlFor={id}>
        {t('ptask.note.label')}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={2000}
        className="v2-floor-field"
        value={text}
        onChange={(e) => {
          setSaved(false);
          setText(e.target.value);
        }}
      />
      <SpeakToFill
        fieldName={t('ptask.note.label')}
        service={speech}
        hint={false}
        onUse={(s) => {
          setSaved(false);
          setText(s.text);
        }}
      />
      <div>
        <Button
          small
          disabled={pending || text.trim() === ''}
          onClick={() =>
            void onSave(text.trim()).then((ok) => {
              if (!ok) return;
              setText('');
              setSaved(true);
            })
          }
        >
          {t('ptask.note.save')}
        </Button>
      </div>
      {saved ? (
        <p className="v2-sub" role="status">
          {t('ptask.note.saved')}
        </p>
      ) : null}
    </div>
  );
}

type Props = {
  item: PlantTaskItem;
  config: Config | undefined;
  /** The acting person (the one chosen on a shared phone), sent with each command. */
  personId: string | null;
  /** Whether this login may run the task's buttons: maintenance, or the person it is assigned to. */
  canWork: boolean;
  heading?: ReactNode;
  /** Draw the task's photos (with Add) inside the card: the Floor, where there is no ticket page around it. */
  photos?: boolean;
  /** Start, Done and the note; off on the ticket page for maintenance, whose action bar already has them. */
  buttons?: boolean;
};

/** The task's answers and commands: tick a point, Start, Done, a note; each reads the task list again after. */
function useTaskWork(item: PlantTaskItem, personId: string | null) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ticketId = item.ticketId ?? '';
  const who = personId ? { personId } : {};
  const refresh = () => client.invalidateQueries({ queryKey: TASKS_KEY });
  async function answer(id: string, ok: boolean) {
    setBusy(true);
    setFailed(null);
    try {
      await answerChecks(ticketId, { checks: [{ id, ok }] });
      await refresh();
    } catch {
      setFailed(t('ptask.failed'));
    } finally {
      setBusy(false);
    }
  }
  async function run(action: 'start' | 'close') {
    const body = action === 'close' ? { ...who, kind: 'done' } : who;
    if (await command.run(ticketId, action, body)) await refresh();
  }
  const note = (text: string) => command.run(ticketId, 'update', { ...who, text });
  return { command, busy, failed, answer, run, note };
}

function TaskHead({ item, config, heading }: Pick<Props, 'item' | 'config' | 'heading'>) {
  const { t } = useTranslation();
  return (
    <div className="v2-ptask-task-head">
      {heading}
      <TaskStatus item={item} />
      <CategoryPill label={categoryLabel(config, item.category)} />
      {item.repeats ? <RepeatMark /> : null}
      {item.dueTime ? (
        <span className="v2-sub">{t('ptask.today.due', { time: item.dueTime })}</span>
      ) : null}
    </div>
  );
}

/** Start while not started, then Done (held back until every point is answered); the task's page from the Floor. */
function TaskButtons({
  item,
  pending,
  photos,
  onRun,
}: {
  item: PlantTaskItem;
  pending: boolean;
  photos: boolean;
  onRun: (action: 'start' | 'close') => void;
}) {
  const { t } = useTranslation();
  const blocker = doneBlocker(item, t);
  const start = item.status === 'open';
  return (
    <>
      <div className="v2-ticket-buttons">
        <Button
          primary
          disabled={pending || (!start && blocker !== null)}
          onClick={() => onRun(start ? 'start' : 'close')}
        >
          {start ? t('ptask.today.start') : t('ptask.today.done')}
        </Button>
        {item.ticketId && photos ? (
          <Link to={`/desk/${item.ticketId}`} className="v2-btn v2-btn-ghost">
            {t('ptask.today.open')}
          </Link>
        ) : null}
      </div>
      {!start && blocker ? <p className="v2-sub">{blocker}</p> : null}
      {item.needsPhoto ? <p className="v2-sub">{t('ptask.today.photoFirst')}</p> : null}
    </>
  );
}

function Failures({ failed, error }: { failed: string | null; error: string | null }) {
  const text = failed ?? error;
  return text ? <Notice tone="loss" title={text} /> : null;
}

/** A closed task's checklist in one line on the worker's list: how many points, and how many were Not OK. */
function ClosedChecks({ item }: { item: PlantTaskItem }) {
  const { t } = useTranslation();
  const bad = item.checklist.filter((c) => c.ok === false).length;
  return (
    <p className="v2-sub">
      {t('ptask.checks.closed', { count: item.checklist.length })}
      {bad > 0 ? ` · ${t('ptask.checks.notOk', { count: bad })}` : ''}
    </p>
  );
}

function Checklist({
  item,
  names,
  locked,
  work,
}: {
  item: PlantTaskItem;
  names: Record<string, string>;
  locked: boolean;
  work: ReturnType<typeof useTaskWork>;
}) {
  if (item.checklist.length === 0) return null;
  if (locked && !OPEN.has(item.status)) return <ClosedChecks item={item} />;
  return (
    <ul className="v2-ptask-checks">
      {item.checklist.map((c) => (
        <CheckRow
          key={c.id}
          check={c}
          names={names}
          locked={locked}
          busy={work.busy}
          onAnswer={(ok) => void work.answer(c.id, ok)}
        />
      ))}
    </ul>
  );
}

/** Who sees what: the people's names, whether the task is open, started, and this login's buttons shown. */
function flagsOf({ item, config, canWork, buttons = true }: Props) {
  const open = OPEN.has(item.status) && item.ticketId !== null;
  return {
    names: Object.fromEntries((config?.people ?? []).map((p) => [p.id, p.name])),
    open,
    acts: buttons && canWork && open,
    started: item.status === 'working' || item.status === 'waiting',
  };
}

/**
 * A raised plant task's work (ADR 0450): its checklist answered in place (each answer kept with who and when), then
 * Start, a note (typed or spoken), and Done once every point is answered. Used on the ticket page, on the Floor's
 * "Today's tasks" and on Desk Mine. The server decides who may (maintenance, or the person it is assigned to) and
 * refuses Done without the checklist or the photo.
 */
export function TaskWork(props: Props) {
  const { item, config, canWork, heading } = props;
  const work = useTaskWork(item, props.personId);
  const { names, open, acts, started } = flagsOf(props);
  return (
    <div className="v2-stack v2-ticket-gap-sm">
      <TaskHead item={item} config={config} heading={heading} />
      <Checklist item={item} names={names} locked={!canWork || !started} work={work} />
      {acts && started ? <NoteBox pending={work.command.pending} onSave={work.note} /> : null}
      <Failures failed={work.failed} error={work.command.error} />
      {acts ? (
        <TaskButtons
          item={item}
          pending={work.command.pending}
          photos={props.photos === true}
          onRun={(a) => void work.run(a)}
        />
      ) : null}
      {props.photos && item.needsPhoto && open ? (
        <TicketPhotos ticketId={item.ticketId ?? ''} canAdd={canWork && open} />
      ) : null}
    </div>
  );
}
