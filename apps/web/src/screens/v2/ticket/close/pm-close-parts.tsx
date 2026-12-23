import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import type { TicketDetail } from '../../../../api.js';
import { formatMinutes, formatTime } from '../../../../components/format.js';
import {
  METER_KEY,
  readingValue,
  setNote,
  setReading,
  setSectionComment,
  setTicked,
  type PmDraft,
} from '../../../../components/pmDraft.js';
import { Field } from '../../../../ui/v2/close-kit.js';
import { TickRow } from '../../../../ui/v2/tick-row.js';
import { pmBySection, pmReadingText, pmTickText } from '../../pm-points.js';
import type { SaveState } from './pm-draft-save.js';

export type Draft = (update: (current: PmDraft) => PmDraft) => void;

/** A point's note box (ADR 0276), under its row once opened or when it has words. */
function NoteField(props: { item: PmChecklistItem; draft: PmDraft; onChange: Draft }) {
  const { t } = useTranslation();
  const id = `pm-note-${props.item.id}`;
  return (
    <Field id={id} label={t('pm.close.note', { n: props.item.point })}>
      <input
        id={id}
        value={props.draft.notes[props.item.id] ?? ''}
        maxLength={500}
        placeholder={t('pm.close.notePlaceholder')}
        onChange={(event) =>
          props.onChange((current) => setNote(current, props.item.id, event.target.value))
        }
      />
    </Field>
  );
}

/** The point's own "Note" button, on its row: it opens the note box under it and shows when a note is written. */
function NoteButton(props: {
  item: PmChecklistItem;
  has: boolean;
  open: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  // A measured point has one row per axis, so the button is described by the axis it is for ("Backlash X"); the
  // description, not the name, carries it, so the reading box stays the only control labelled with those words.
  const describe = props.item.kind === 'reading' ? `pm-note-for-${props.item.id}` : undefined;
  return (
    <button
      type="button"
      className="v2-pm-note-btn"
      data-has={props.has}
      aria-expanded={props.open}
      aria-label={t('pm.close.noteOn', { n: props.item.point })}
      aria-describedby={describe}
      onClick={props.onOpen}
    >
      {props.has ? t('pm.close.noteWritten') : t('pm.close.addNote')}
      {describe ? (
        <span id={describe} className="v2-sr">
          {props.item.label}
        </span>
      ) : null}
    </button>
  );
}

/** One point: its tick (or its reading box) with the Note button beside it, and the note under it when open. */
function PointRow(props: {
  item: PmChecklistItem;
  draft: PmDraft;
  onChange: Draft;
  children: ReactNode;
}) {
  const has = (props.draft.notes[props.item.id] ?? '') !== '';
  const [open, setOpen] = useState(has);
  return (
    <div className="v2-pm-point">
      <div className="v2-pm-row">
        {props.children}
        <NoteButton item={props.item} has={has} open={open} onOpen={() => setOpen(true)} />
      </div>
      {open ? <NoteField item={props.item} draft={props.draft} onChange={props.onChange} /> : null}
    </div>
  );
}

/** A section's comment box, at the end of the section (ADR 0276). */
function SectionComment(props: { name: string; draft: PmDraft; onChange: Draft }) {
  const { t } = useTranslation();
  const id = `pm-section-${props.name.replace(/[^A-Za-z0-9]+/g, '-')}`;
  return (
    <Field id={id} label={t('pm.close.sectionComment', { section: props.name })}>
      <textarea
        id={id}
        rows={2}
        maxLength={1000}
        value={props.draft.sectionComments[props.name] ?? ''}
        onChange={(event) =>
          props.onChange((current) => setSectionComment(current, props.name, event.target.value))
        }
      />
    </Field>
  );
}

/** Ticks or unticks every point of one section at once, as the plant's own tool does. */
function tickAll(draft: PmDraft, items: readonly PmChecklistItem[], ticked: boolean): PmDraft {
  return items.reduce((current, item) => setTicked(current, item.id, ticked), draft);
}

/**
 * The plan's tick points, under the form's section headings, each with the form's own words (ADR 0275), a note and,
 * per section, a comment (ADR 0276). Every point starts unticked; the count says how many are ticked.
 */
export function Checklist(props: { ticks: PmChecklistItem[]; draft: PmDraft; onChange: Draft }) {
  const { t } = useTranslation();
  if (props.ticks.length === 0) return null;
  const done = props.ticks.filter((item) => !props.draft.undone.includes(item.id)).length;
  return (
    <section className="flex flex-col gap-3" aria-label={t('pm.close.checklist')}>
      <div className="v2-pm-head">
        <h3 className="v2-h3">{t('pm.close.checklist')}</h3>
        <span className="v2-pm-count" aria-live="polite">
          {t('pm.close.progress', { done, total: props.ticks.length })}
        </span>
      </div>
      {pmBySection(props.ticks).map((group) => {
        const allTicked = group.items.every((item) => !props.draft.undone.includes(item.id));
        return (
          <div key={group.name ?? ''} className="v2-card v2-pad flex flex-col gap-2">
            <div className="v2-pm-head">
              {group.name ? <h4 className="v2-sub v2-pm-section">{group.name}</h4> : <span />}
              <button
                type="button"
                className="v2-pm-note-btn"
                onClick={() =>
                  props.onChange((current) => tickAll(current, group.items, !allTicked))
                }
              >
                {allTicked ? t('pm.close.untickAll') : t('pm.close.tickAll')}
              </button>
            </div>
            {group.items.map((item) => (
              <PointRow key={item.id} item={item} draft={props.draft} onChange={props.onChange}>
                <TickRow
                  label={pmTickText(item)}
                  checked={!props.draft.undone.includes(item.id)}
                  onChange={(checked) =>
                    props.onChange((current) => setTicked(current, item.id, checked))
                  }
                />
              </PointRow>
            ))}
            {group.name ? (
              <SectionComment name={group.name} draft={props.draft} onChange={props.onChange} />
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** One reading box: the form's name with its unit, a numeric keypad on a phone, and its note. */
function ReadingBox(props: {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  // A letter or a second point is kept as typed and named here, so Finish is never off without a word.
  const wrong = props.value.trim() !== '' && readingValue(props.value) === null;
  return (
    <Field id={props.id} label={props.label}>
      <input
        id={props.id}
        inputMode="decimal"
        value={props.value}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${props.id}-wrong` : undefined}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {wrong ? (
        <span id={`${props.id}-wrong`} className="v2-pm-wrong">
          {t('pm.close.notANumber')}
        </span>
      ) : null}
    </Field>
  );
}

/** The plan's measured readings and, when the plan has a meter, the machine's reading (R6). */
export function Readings(props: {
  readings: PmChecklistItem[];
  meter: boolean;
  draft: PmDraft;
  onChange: Draft;
}) {
  const { t } = useTranslation();
  const boxes = props.readings.filter((item) => item.kind === 'reading');
  if (boxes.length === 0 && !props.meter) return null;
  return (
    <section className="v2-card v2-pad flex flex-col gap-2" aria-label={t('pm.close.readings')}>
      <h3 className="v2-h3">{t('pm.close.readings')}</h3>
      {boxes.map((item) => (
        <PointRow key={item.id} item={item} draft={props.draft} onChange={props.onChange}>
          <ReadingBox
            id={`pm-reading-${item.id}`}
            label={pmReadingText(item)}
            value={props.draft.readings[item.id] ?? ''}
            onChange={(text) => props.onChange((current) => setReading(current, item.id, text))}
          />
        </PointRow>
      ))}
      {props.meter ? (
        <ReadingBox
          id="pm-reading-meter"
          label={t('pm.close.meter')}
          value={props.draft.readings[METER_KEY] ?? ''}
          onChange={(text) => props.onChange((current) => setReading(current, METER_KEY, text))}
        />
      ) : null}
    </section>
  );
}

/** The one closing comment; the close stores it as `comments` (null when empty). */
export function Comments(props: { draft: PmDraft; onChange: Draft }) {
  const { t } = useTranslation();
  return (
    <Field id="pm-comments" label={t('pm.close.comment')}>
      <textarea
        id="pm-comments"
        value={props.draft.comments}
        placeholder={t('pm.close.commentPlaceholder')}
        onChange={(event) =>
          props.onChange((current) => ({ ...current, comments: event.target.value }))
        }
      />
    </Field>
  );
}

/** Minutes each person has been on the job, from its join and leave records (open ones up to now). */
function minutesOn(detail: TicketDetail, personId: string, now: number): number {
  let ms = 0;
  for (const span of detail.intervals) {
    if (span.personId !== personId) continue;
    const end = span.endedAt ? Date.parse(span.endedAt) : now;
    ms += Math.max(0, end - Date.parse(span.startedAt));
  }
  return Math.round(ms / 60000);
}

interface OnJob {
  personId: string;
  role: 'primary' | 'support';
  leftAt: string | null;
}

/**
 * The people on the job: the one who leads it (the person who started it), then everyone who joined, then anyone with
 * time on it who is in neither list; each once.
 */
export function peopleOnJob(detail: TicketDetail): OnJob[] {
  const out = new Map<string, OnJob>();
  const lead = detail.ticket.leadPersonId;
  if (lead) out.set(lead, { personId: lead, role: 'primary', leftAt: null });
  for (const member of detail.people)
    if (!out.has(member.personId))
      out.set(member.personId, {
        personId: member.personId,
        role: member.role === 'primary' ? 'primary' : 'support',
        leftAt: member.leftAt ?? null,
      });
  for (const span of detail.intervals)
    if (!out.has(span.personId))
      out.set(span.personId, { personId: span.personId, role: 'support', leftAt: null });
  return [...out.values()];
}

/** The people put on this PM's planned date who are not on the job: the report says so, with no time against them. */
export function plannedOnly(detail: TicketDetail): string[] {
  const on = new Set(peopleOnJob(detail).map((member) => member.personId));
  return (detail.pmPlannedPeople ?? []).filter((id) => !on.has(id));
}

/** Who did the PM: the job's people from its lead, join and leave records, with their time on it (ADR 0276). */
export function People(props: {
  detail: TicketDetail;
  names: Record<string, string>;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const now = Date.now();
  const crew = peopleOnJob(props.detail);
  return (
    <section className="v2-card v2-pad flex flex-col gap-2" aria-label={t('pm.close.people')}>
      <h3 className="v2-h3">{t('pm.close.people')}</h3>
      {crew.length === 0 ? <p className="v2-sub">{t('pm.close.peopleNone')}</p> : null}
      <ul className="flex flex-col gap-1">
        {crew.map((member) => (
          <li key={member.personId} className="v2-pm-person">
            <span>{props.names[member.personId] ?? t('pm.close.someone')}</span>
            <span className="v2-sub">
              {t(member.role === 'primary' ? 'pm.close.leads' : 'pm.close.supports')}
              {' · '}
              {formatMinutes(minutesOn(props.detail, member.personId, now))}
              {member.leftAt
                ? ` · ${t('pm.close.left', { at: formatTime(member.leftAt, props.timeZone) })}`
                : ''}
            </span>
          </li>
        ))}
        {plannedOnly(props.detail).map((id) => (
          <li key={id} className="v2-pm-person">
            <span>{props.names[id] ?? t('pm.close.someone')}</span>
            <span className="v2-sub">{t('pm.close.plannedOnly')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where saving stands, in words, under the heading; read out when it changes. */
export function SaveLine({ state, timeZone }: { state: SaveState; timeZone: string }) {
  const { t } = useTranslation();
  const words =
    state.kind === 'saving'
      ? t('pm.close.saving')
      : state.kind === 'failed'
        ? t('pm.close.notSaved')
        : state.at
          ? t('pm.close.savedAt', { at: formatTime(state.at, timeZone) })
          : t('pm.close.savesItself');
  return (
    <p className="v2-sub" aria-live="polite" data-save={state.kind}>
      {words}
    </p>
  );
}
