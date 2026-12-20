/* eslint-disable i18next/no-literal-string -- class names, keys and option values only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ROSTER_TEAMS, type RosterRules, type RosterShifts } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { saveSettings } from './api.js';
import { PositionForm, PositionList } from './Positions.js';
import { Outcome, useSave } from './save.js';
import type { Reply } from './model.js';

/**
 * The General shift (Bhaven's review row 67): a day shift nobody rotates into or out of. Its hours are a starting
 * guess the head changes here.
 */
const GENERAL_SHIFT: RosterShifts[number] = {
  code: 'G',
  name: 'General shift',
  startsAt: '09:00',
  endsAt: '17:30',
  rotates: false,
};

/** His three shifts with their half-hour handover, and the General shift: what a plant with no shifts saved starts from. */
const STARTING_SHIFTS: RosterShifts = [
  { code: '1', name: '1st shift', startsAt: '07:00', endsAt: '15:30' },
  { code: '2', name: '2nd shift', startsAt: '15:00', endsAt: '23:30' },
  { code: '3', name: '3rd shift', startsAt: '23:00', endsAt: '07:30' },
  GENERAL_SHIFT,
];

const MAX_SHIFTS = 6;

/** "Rotates with the others": off for the General shift, whose people stay in it until moved by hand. */
function RotatesBox({
  shift,
  onChange,
}: {
  shift: RosterShifts[number];
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="v2-switch">
      <input
        type="checkbox"
        checked={shift.rotates !== false}
        onChange={(e) => onChange(e.target.checked)}
      />
      {t('teamReview.shift.rotates')}
    </label>
  );
}

function ShiftsForm({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const state = useSave();
  const [shifts, setShifts] = useState<RosterShifts>(
    reply.shifts.length ? reply.shifts : STARTING_SHIFTS,
  );
  const set = (i: number, key: keyof RosterShifts[number], value: string | boolean) =>
    setShifts(shifts.map((s, at) => (at === i ? { ...s, [key]: value } : s)));
  const general = shifts.some((s) => s.rotates === false) || shifts.length >= MAX_SHIFTS;
  return (
    <Panel title={t('planner.settings.shifts')} sub={t('planner.settings.shifts.sub')}>
      <div className="v2-crud-form">
        {shifts.map((s, i) => (
          <div key={i} className="v2-planner-filters">
            {(['code', 'name', 'startsAt', 'endsAt'] as const).map((key) => (
              <label key={key} className="v2-crud-field">
                {t(`planner.settings.shift.${key}`)}
                <input
                  type={key === 'startsAt' || key === 'endsAt' ? 'time' : 'text'}
                  value={s[key]}
                  onChange={(e) => set(i, key, e.target.value)}
                />
              </label>
            ))}
            <RotatesBox shift={s} onChange={(on) => set(i, 'rotates', on)} />
          </div>
        ))}
        <Outcome state={state} />
        <div className="v2-crud-actions">
          {general ? null : (
            <Button onClick={() => setShifts([...shifts, GENERAL_SHIFT])}>
              {t('teamReview.shift.addGeneral')}
            </Button>
          )}
          <Button primary onClick={() => void state.run(() => saveSettings({ shifts }))}>
            {t('planner.save')}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

const list = (text: string): string[] =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const limit = (text: string): number | null => (text === '' ? null : Number(text));

function Limits({ rules, setRules }: { rules: RosterRules; setRules: (r: RosterRules) => void }) {
  const { t } = useTranslation();
  return (
    <>
      {ROSTER_TEAMS.map((team) => (
        <label key={team} className="v2-crud-field">
          {t('planner.settings.limit', { team: t(`planner.team.${team}`) })}
          <input
            type="number"
            min={0}
            max={84}
            value={rules.weeklyOvertimeLimit[team] ?? ''}
            placeholder={t('planner.overtime.noLimit')}
            onChange={(e) =>
              setRules({
                ...rules,
                weeklyOvertimeLimit: {
                  ...rules.weeklyOvertimeLimit,
                  [team]: limit(e.target.value),
                },
              })
            }
          />
        </label>
      ))}
    </>
  );
}

/** Days per week, the weekly overtime agreed for each team, the roles that lead a cell, the staffed segments. */
function RulesForm({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const state = useSave();
  const [rules, setRules] = useState<RosterRules>(reply.rules);
  const [roles, setRoles] = useState(reply.rules.staffRoles.join(', '));
  const [segments, setSegments] = useState(reply.rules.staffedSegments.join(', '));
  const save = () =>
    state.run(() =>
      saveSettings({
        rules: { ...rules, staffRoles: list(roles), staffedSegments: list(segments) },
      }),
    );
  return (
    <Panel title={t('planner.settings.rules')} sub={t('planner.settings.rules.sub')}>
      <div className="v2-crud-form">
        <label className="v2-crud-field">
          {t('planner.settings.days')}
          <input
            type="number"
            min={1}
            max={7}
            value={rules.daysPerWeek}
            onChange={(e) => setRules({ ...rules, daysPerWeek: Number(e.target.value) })}
          />
        </label>
        <Limits rules={rules} setRules={setRules} />
        <label className="v2-crud-field">
          {t('planner.settings.roles')}
          <input value={roles} onChange={(e) => setRoles(e.target.value)} />
        </label>
        <label className="v2-crud-field">
          {t('planner.settings.segments')}
          <input value={segments} onChange={(e) => setSegments(e.target.value)} />
        </label>
        <Outcome state={state} />
        <div className="v2-crud-actions">
          <Button primary onClick={() => void save()}>
            {t('planner.save')}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

/** The Settings tab: shifts, rules and positions, for a head or an admin. */
export function SettingsTab({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  if (!reply.may.settings) return <Notice tone="neutral" title={t('planner.settings.denied')} />;
  return (
    <>
      <ShiftsForm reply={reply} />
      <RulesForm reply={reply} />
      {reply.shifts.length ? <PositionForm reply={reply} /> : null}
      <PositionList reply={reply} />
    </>
  );
}
