/* eslint-disable i18next/no-literal-string -- ids, routes and icon names only; every visible word goes through t() */
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { CreatePlantTaskBody, Repeat } from '@uptimo/shared';
import { getConfig, getMe, getState, type Config } from '../../../api.js';
import { ApiError, holds, idempotencyKey } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ChoiceField, Field } from '../../../ui/v2/close-kit.js';
import { Icon } from '../../../ui/v2/icons.js';
import { Notice } from '../../../ui/v2/notice.js';
import { TickRow } from '../../../ui/v2/tick-row.js';
import { DeskFrame } from '../desk/Frame.js';
import { plantToday } from '../desk/model.js';
import { createTask, TASKS_KEY } from './api.js';
import { assignable } from './model.js';
import { RepeatBox } from './RepeatBox.js';
import { TASKS_PATH } from './paths.js';
import './plant-tasks.css';

type Values = {
  title: string;
  category: string;
  location: string;
  assigneeId: string;
  backupId: string;
  startsOn: string;
  dueTime: string;
  needsPhoto: boolean;
  checks: string[];
  repeat: Repeat;
  custom: boolean;
};

const blank = (today: string): Values => ({
  title: '',
  category: '',
  location: '',
  assigneeId: '',
  backupId: '',
  startsOn: today,
  dueTime: '',
  needsPhoto: false,
  checks: [],
  repeat: { every: 'none' },
  custom: false,
});

/** The most checklist points a task takes (the server's limit). */
const MAX_POINTS = 60;

/** As the server asks: a name of two letters or more, and someone to do it. */
const ready = (v: Values) => v.title.trim().length >= 2 && v.assigneeId !== '';

/** The body the server takes: empty points dropped, numbered in order. */
function bodyOf(v: Values): CreatePlantTaskBody {
  const points = v.checks.map((c) => c.trim()).filter(Boolean);
  return {
    title: v.title.trim(),
    location: v.location.trim() || null,
    detail: {
      category: v.category || null,
      checklist: points.map((label, i) => ({ id: String(i + 1), label })),
      needsPhoto: v.needsPhoto,
      needsCheck: false,
      dueTime: v.dueTime || null,
    },
    assigneeId: v.assigneeId,
    backupId: v.backupId && v.backupId !== v.assigneeId ? v.backupId : null,
    startsOn: v.startsOn,
    repeat: v.repeat,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="v2-card v2-pad v2-stack v2-ticket-gap">
      <h2 className="v2-h2">{title}</h2>
      {children}
    </section>
  );
}

type Update = (patch: Partial<Values>) => void;

function What({ v, update, config }: { v: Values; update: Update; config: Config }) {
  const { t } = useTranslation();
  const categories = (config.lists.task_category ?? []).filter((c) => c.active);
  return (
    <Section title={t('ptask.section.what')}>
      <Field id="task-title" label={t('ptask.field.title')}>
        <input
          id="task-title"
          maxLength={200}
          placeholder={t('ptask.field.titleHint')}
          value={v.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </Field>
      <div className="v2-ptask-pair">
        <ChoiceField
          id="task-category"
          label={t('ptask.field.category')}
          value={v.category}
          options={categories.map((c) => ({ value: c.code, label: c.label }))}
          empty={t('closes.form.select')}
          onChange={(category) => update({ category })}
        />
        <Field id="task-where" label={t('ptask.field.location')}>
          <input
            id="task-where"
            maxLength={120}
            value={v.location}
            onChange={(e) => update({ location: e.target.value })}
          />
        </Field>
      </div>
    </Section>
  );
}

function Who({ v, update, config }: { v: Values; update: Update; config: Config }) {
  const { t } = useTranslation();
  const people = assignable(config).map((p) => ({ value: p.id, label: p.name }));
  return (
    <Section title={t('ptask.section.who')}>
      <div className="v2-ptask-pair">
        <ChoiceField
          id="task-assignee"
          label={t('ptask.field.assignee')}
          value={v.assigneeId}
          options={people}
          empty={t('closes.form.select')}
          onChange={(assigneeId) => update({ assigneeId })}
        />
        <ChoiceField
          id="task-backup"
          label={t('ptask.field.backup')}
          value={v.backupId}
          options={people.filter((p) => p.value !== v.assigneeId)}
          empty={t('ptask.field.backupNone')}
          onChange={(backupId) => update({ backupId })}
        />
      </div>
    </Section>
  );
}

function When({ v, update }: { v: Values; update: Update }) {
  const { t } = useTranslation();
  return (
    <Section title={t('ptask.section.when')}>
      <div className="v2-ptask-pair">
        <Field
          id="task-day"
          label={
            v.repeat.every === 'none' ? t('ptask.field.startsOn') : t('ptask.field.startsOnRepeat')
          }
        >
          <input
            id="task-day"
            type="date"
            value={v.startsOn}
            onChange={(e) => e.target.value && update({ startsOn: e.target.value })}
          />
        </Field>
        <Field id="task-due" label={t('ptask.field.dueTime')}>
          <input
            id="task-due"
            type="time"
            value={v.dueTime}
            onChange={(e) => update({ dueTime: e.target.value })}
          />
        </Field>
      </div>
      <RepeatBox
        value={v.repeat}
        startsOn={v.startsOn}
        custom={v.custom}
        onChange={(repeat) => update({ repeat })}
        onCustom={(custom) => update({ custom })}
      />
    </Section>
  );
}

function Checks({ v, update }: { v: Values; update: Update }) {
  const { t } = useTranslation();
  const set = (i: number, text: string) =>
    update({ checks: v.checks.map((c, j) => (j === i ? text : c)) });
  return (
    <Section title={t('ptask.section.checks')}>
      {v.checks.length === 0 ? <p className="v2-sub">{t('ptask.field.noChecks')}</p> : null}
      <ol className="v2-ptask-points">
        {v.checks.map((c, i) => (
          <li key={i}>
            <Field id={`task-check-${i}`} label={t('ptask.field.checkLabel', { n: i + 1 })}>
              <div className="v2-ptask-point">
                <input
                  id={`task-check-${i}`}
                  maxLength={200}
                  value={c}
                  onChange={(e) => set(i, e.target.value)}
                />
                <button
                  type="button"
                  className="v2-btn v2-btn-ghost v2-btn-small"
                  aria-label={t('ptask.field.removeCheck', { n: i + 1 })}
                  onClick={() => update({ checks: v.checks.filter((_, j) => j !== i) })}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            </Field>
          </li>
        ))}
      </ol>
      <div>
        <Button
          small
          disabled={v.checks.length >= MAX_POINTS}
          onClick={() => update({ checks: [...v.checks, ''] })}
        >
          {t('ptask.field.addCheck')}
        </Button>
      </div>
      <TickRow
        label={t('ptask.field.needsPhoto')}
        checked={v.needsPhoto}
        onChange={(needsPhoto) => update({ needsPhoto })}
      />
    </Section>
  );
}

function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

function TaskForm({ config, today }: { config: Config; today: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [v, setV] = useState<Values>(() => blank(today));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update: Update = (patch) => setV((old) => ({ ...old, ...patch }));
  // One key per body: Save pressed again after a failure resends the same task, not a second one.
  const sent = useRef<{ body: string; key: string } | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready(v) || pending) return;
    setPending(true);
    setError(null);
    try {
      const body = bodyOf(v);
      const text = JSON.stringify(body);
      if (sent.current?.body !== text) sent.current = { body: text, key: idempotencyKey() };
      await createTask(body, sent.current.key);
      await Promise.all([
        client.invalidateQueries({ queryKey: TASKS_KEY }),
        client.invalidateQueries({ queryKey: ['state'] }),
      ]);
      void navigate(TASKS_PATH);
    } catch (failure) {
      setError(failureText(failure, t('ptask.failed')));
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      aria-label={t('ptask.new.title')}
      className="v2-stack v2-ticket-gap v2-ptask-form"
    >
      <p className="v2-sub">{t('ptask.new.sub')}</p>
      <What v={v} update={update} config={config} />
      <Who v={v} update={update} config={config} />
      <When v={v} update={update} />
      <Checks v={v} update={update} />
      {error ? <Notice tone="loss" title={error} /> : null}
      {ready(v) ? null : <p className="v2-sub">{t('ptask.needs')}</p>}
      <div className="v2-ticket-buttons">
        <Button onClick={() => navigate(-1)}>{t('common.back')}</Button>
        <button type="submit" disabled={!ready(v) || pending} className="v2-btn v2-btn-primary">
          {pending ? t('common.saving') : t('ptask.save')}
        </button>
      </div>
    </form>
  );
}

/**
 * `/desk/tasks/new` (ADR 0450): one form for a one-off or a repeating plant task. What, Who (with the person who
 * covers when they are away), When with the calendar Repeat box, and an optional checklist. Only a login that
 * assigns work (`tickets.assign`) plans tasks.
 */
export function NewTaskPage(): ReactNode {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  const role = me.data?.user.role;
  let body: ReactNode;
  // The form starts on the plant's today, so it waits for the plant's clock as well as its time zone.
  if (role === undefined || !config.data || !state.data)
    body = <p className="v2-sub">{t('common.loading')}</p>;
  else if (!holds(role, 'tickets.assign'))
    body = <Notice tone="neutral" title={t('ptask.notAllowed')} />;
  else
    body = (
      <TaskForm
        config={config.data}
        today={plantToday(config.data.timeZone, new Date(state.data.now))}
      />
    );
  return (
    <DeskFrame title={t('ptask.new.title')} current="open">
      {body}
    </DeskFrame>
  );
}
