/* eslint-disable i18next/no-literal-string -- field names, kinds and setting keys only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { APPROVAL_STEPS_SETTING, type RequestKind } from '@uptimo/shared/approval-steps';
import { LEAVE_SETTINGS_KEY } from '@uptimo/shared/leave';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Field } from '../../../ui/v2/form-sheet.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Skeleton } from '../../../ui/v2/screen-states.js';
import { useSaveSetting, useSettingsRows } from './request-data.js';
import './request-settings.css';
import {
  WHO_KEYS,
  newStepKey,
  readRequestSettings,
  stepDrafts,
  stepsOf,
  typeDrafts,
  typesOf,
  withSteps,
  type RequestSettings as Settings,
  type StepDraft,
  type TypeDraft,
  type Who,
} from './requests-model.js';

type Save = ReturnType<typeof useSaveSetting>;

/** The kinds a person can ask for today; travel joins when its screens ship (a way in to nothing is never shown). */
const LIVE_KINDS: readonly RequestKind[] = ['leave', 'travel'];

function SaveLine(p: { save: Save; saving: string; okKey: 'steps.saved' | 'leaveTypes.saved' }) {
  const { t } = useTranslation();
  if (p.save.variables?.key !== p.saving) return null;
  if (p.save.isError)
    return (
      <p role="alert" className="v2-seg v2-seg-loss">
        {t('leave.saveFailed', { message: describeFailure(p.save.error) })}
      </p>
    );
  return p.save.isSuccess ? (
    <p role="status" className="v2-sub">
      {t(p.okKey)}
    </p>
  ) : null;
}

/** One step: what the trail calls it, who may sign it, and the size it starts at. */
function StepRow(p: {
  kind: RequestKind;
  n: number;
  step: StepDraft;
  onChange: (step: StepDraft) => void;
  onRemove: (() => void) | null;
}) {
  const { t } = useTranslation();
  const { step } = p;
  return (
    <li className="approvals-step">
      <span className="approvals-step-n">{t('steps.step', { n: p.n })}</span>
      <Field
        field={{ name: 'label', label: t('steps.label'), required: true, maxLength: 60 }}
        value={step.label}
        onChange={(label) => p.onChange({ ...step, label })}
      />
      <label className="v2-crud-field">
        {t('steps.roles')}
        <select
          value={step.who}
          onChange={(e) => p.onChange({ ...step, who: e.target.value as Who })}
        >
          {WHO_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`steps.who.${key}`)}
            </option>
          ))}
        </select>
      </label>
      <Field
        field={{
          name: 'over',
          label: `${t('steps.over')} (${t(`steps.over.${p.kind}`)})`,
          kind: 'number',
        }}
        value={step.over}
        onChange={(over) => p.onChange({ ...step, over })}
      />
      {p.onRemove ? (
        <Button small tier="tertiary" onClick={p.onRemove}>
          {t('steps.removeShort')}
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
    </li>
  );
}

/** Who signs one kind of request, in order; the company's own list or the built-in step. */
function KindSteps(p: { kind: RequestKind; settings: Settings; save: Save }) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState(() => stepDrafts(p.settings.steps[p.kind]));
  const steps = stepsOf(drafts);
  const write = (value: unknown) => p.save.mutate({ key: APPROVAL_STEPS_SETTING, value });
  const put = (i: number, step: StepDraft) => setDrafts(drafts.map((d, j) => (j === i ? step : d)));
  const add = () =>
    setDrafts([
      ...drafts,
      { key: newStepKey(drafts), label: t('steps.newLabel'), who: 'head', over: '' },
    ]);
  return (
    <div className="approvals-kind">
      <h3 className="v2-h3">{t(`steps.kind.${p.kind}`)}</h3>
      {p.settings.steps[p.kind] === null ? <p className="v2-sub">{t('steps.default')}</p> : null}
      <ol className="approvals-steps">
        {drafts.map((step, i) => (
          <StepRow
            key={step.key}
            kind={p.kind}
            n={i + 1}
            step={step}
            onChange={(next) => put(i, next)}
            onRemove={drafts.length > 1 ? () => setDrafts(drafts.filter((_, j) => j !== i)) : null}
          />
        ))}
      </ol>
      <div className="approvals-actions">
        {drafts.length < 5 ? (
          <Button small onClick={add}>
            {t('steps.add')}
          </Button>
        ) : null}
        {p.settings.steps[p.kind] !== null ? (
          <Button small onClick={() => write(withSteps(p.settings.stored, p.kind, null))}>
            {t('steps.reset')}
          </Button>
        ) : null}
        <Button
          small
          primary
          disabled={steps === null || p.save.isPending}
          onClick={() => steps && write(withSteps(p.settings.stored, p.kind, steps))}
        >
          {t('steps.save')}
        </Button>
      </div>
      {steps === null ? <p className="v2-sub">{t('steps.needRole')}</p> : null}
    </div>
  );
}

function TypeRow(p: {
  type: TypeDraft;
  onChange: (t: TypeDraft) => void;
  onRemove: (() => void) | null;
}) {
  const { t } = useTranslation();
  return (
    <li className="approvals-step">
      <Field
        field={{ name: 'label', label: t('leaveTypes.name'), required: true, maxLength: 40 }}
        value={p.type.label}
        onChange={(label) => p.onChange({ ...p.type, label })}
      />
      <Field
        field={{ name: 'days', label: t('leaveTypes.days'), kind: 'number' }}
        value={p.type.days}
        onChange={(days) => p.onChange({ ...p.type, days })}
      />
      {p.onRemove ? (
        <Button small tier="tertiary" onClick={p.onRemove}>
          {t('steps.removeShort')}
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
    </li>
  );
}

/** The company's leave types and the month its leave year starts. */
function LeaveTypes(p: { settings: Settings; save: Save }) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState(() => typeDrafts(p.settings.leave.types));
  const [month, setMonth] = useState(String(p.settings.leave.yearStartsMonth));
  const value = typesOf(drafts, Number(month));
  const put = (i: number, d: TypeDraft) => setDrafts(drafts.map((x, j) => (j === i ? d : x)));
  return (
    <Panel title={t('leaveTypes.title')} sub={t('leaveTypes.sub')}>
      <ol className="approvals-steps">
        {drafts.map((type, i) => (
          <TypeRow
            key={type.code || `new-${i}`}
            type={type}
            onChange={(d) => put(i, d)}
            onRemove={drafts.length > 1 ? () => setDrafts(drafts.filter((_, j) => j !== i)) : null}
          />
        ))}
      </ol>
      <p className="v2-sub">{t('leaveTypes.noLimit')}</p>
      <Field
        field={{
          name: 'month',
          label: t('leaveTypes.yearStarts'),
          kind: 'choice',
          choices: ['1', '4'].map((m) => ({ value: m, label: t(`leaveTypes.month.${m}`) })),
        }}
        value={month}
        onChange={setMonth}
      />
      <div className="approvals-actions">
        {drafts.length < 12 ? (
          <Button small onClick={() => setDrafts([...drafts, { code: '', label: '', days: '' }])}>
            {t('leaveTypes.add')}
          </Button>
        ) : null}
        <Button
          small
          primary
          disabled={value === null || p.save.isPending}
          onClick={() => value && p.save.mutate({ key: LEAVE_SETTINGS_KEY, value })}
        >
          {t('leaveTypes.save')}
        </Button>
      </div>
      {value === null ? <p className="v2-sub">{t('leaveTypes.needName')}</p> : null}
      <SaveLine save={p.save} saving={LEAVE_SETTINGS_KEY} okKey="leaveTypes.saved" />
    </Panel>
  );
}

/**
 * Settings › Approvals for requests (ADR 0430): who signs leave and travel, and the leave types. Shown to a login that
 * may change the plant's lists; the server checks the same right on every save.
 */
export function RequestSettings({ allowed }: { allowed: boolean }): ReactNode {
  const { t } = useTranslation();
  const rows = useSettingsRows(allowed);
  const save = useSaveSetting();
  if (!allowed) return null;
  if (rows.isError)
    return (
      <Panel title={t('steps.title')}>
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('steps.readFailed', { message: describeFailure(rows.error) })}
        </p>
        <Button tier="secondary" small onClick={() => void rows.refetch()}>
          {t('steps.retry')}
        </Button>
      </Panel>
    );
  if (!rows.data) return <Skeleton />;
  const settings = readRequestSettings(rows.data);
  // Keyed by what is stored, so a save or a reset draws the drafts again from the new setting.
  const stamp = JSON.stringify(settings.stored);
  return (
    <>
      <Panel title={t('steps.title')} sub={t('steps.sub')}>
        {LIVE_KINDS.map((kind) => (
          <KindSteps key={`${kind}:${stamp}`} kind={kind} settings={settings} save={save} />
        ))}
        <p className="v2-sub">{t('steps.rule')}</p>
        <SaveLine save={save} saving={APPROVAL_STEPS_SETTING} okKey="steps.saved" />
      </Panel>
      <LeaveTypes key={JSON.stringify(settings.leave)} settings={settings} save={save} />
    </>
  );
}
