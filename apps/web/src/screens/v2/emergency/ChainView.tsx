/* eslint-disable i18next/no-literal-string -- setting keys and class names only; every visible word goes through t() */
import { useEffect, useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  EMERGENCY_BACKUP_ROLES,
  type EmergencyChain,
  type EmergencySettings,
} from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { ChoiceControl } from '../../../ui/v2/choice-control.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { CHAIN_KEY, getChain, saveChain } from './api.js';
import type { Words } from './model.js';
import './emergency.css';

type Flag = 'everyone' | 'plantHead' | 'shiftSupervisor' | 'cellSupervisor' | 'cellPeople';
const FLAGS: readonly Flag[] = [
  'everyone',
  'plantHead',
  'shiftSupervisor',
  'cellSupervisor',
  'cellPeople',
];
type Timing = 'waitSeconds' | 'repeatSeconds' | 'maxRounds';
const TIMING: readonly { key: Timing; label: string; min: number; max: number }[] = [
  { key: 'waitSeconds', label: 'emergency.chain.wait', min: 30, max: 600 },
  { key: 'repeatSeconds', label: 'emergency.chain.repeat', min: 30, max: 600 },
  { key: 'maxRounds', label: 'emergency.chain.rounds', min: 1, max: 30 },
];

const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);

/** Named people with a remove each, and a menu to add one more (safety officers, backup people). */
function People(p: {
  label: string;
  ids: readonly string[];
  people: EmergencySettings['people'];
  onChange: (ids: string[]) => void;
  t: Words;
}) {
  const addId = useId();
  const name = (id: string) => p.people.find((x) => x.id === id)?.name ?? id;
  return (
    <div className="v2-crud-field">
      <span>{p.label}</span>
      <div className="v2-em-chips">
        {p.ids.map((id) => (
          <button key={id} type="button" onClick={() => p.onChange(p.ids.filter((x) => x !== id))}>
            {name(id)} ✕
            <span className="sr-only">{p.t('emergency.chain.remove', { name: name(id) })}</span>
          </button>
        ))}
      </div>
      <ChoiceControl
        id={addId}
        ariaLabel={`${p.label}: ${p.t('emergency.chain.add')}`}
        value=""
        options={p.people
          .filter((x) => !p.ids.includes(x.id))
          .map((x) => ({ value: x.id, label: `${x.name} · ${x.role}` }))}
        empty={p.t('emergency.chain.add')}
        onChange={(id) => id && p.onChange([...p.ids, id])}
      />
    </div>
  );
}

function Readiness({ s, t }: { s: EmergencySettings; t: Words }) {
  const { inChain, withPush, noPush } = s.readiness;
  return (
    <Notice
      tone={noPush.length > 0 ? 'risk' : 'plan'}
      title={t('emergency.chain.ready', { inChain, withPush })}
    >
      {noPush.length > 0 ? (
        <p>{t('emergency.chain.noPush', { names: noPush.map((x) => x.name).join(', ') })}</p>
      ) : null}
      <p>{t('emergency.chain.limits')}</p>
    </Notice>
  );
}

type Edit = { chain: EmergencyChain; set: (patch: Partial<EmergencyChain>) => void; t: Words };

/** Who is always alerted, and the roles added when nobody responds. */
function Switches({ chain, set, t }: Edit) {
  return (
    <>
      <fieldset className="v2-crud-field">
        <legend>{t('emergency.chain.always')}</legend>
        {FLAGS.map((flag) => (
          <label key={flag} className="v2-target">
            <input
              type="checkbox"
              checked={chain[flag]}
              onChange={(e) => set({ [flag]: e.target.checked })}
            />
            {t(`emergency.chain.${flag}`)}
          </label>
        ))}
      </fieldset>
      <fieldset className="v2-crud-field">
        <legend>{t('emergency.chain.backup')}</legend>
        {EMERGENCY_BACKUP_ROLES.map((role) => (
          <label key={role} className="v2-target">
            <input
              type="checkbox"
              checked={chain.backupRoles.includes(role)}
              onChange={(e) =>
                set({ backupRoles: toggle(chain.backupRoles, role, e.target.checked) })
              }
            />
            {t(`emergency.chain.role.${role}`)}
          </label>
        ))}
      </fieldset>
    </>
  );
}

/** The waits and the most rounds, kept inside what the server accepts. */
function Timings({ chain, set, t }: Edit) {
  return (
    <fieldset className="v2-crud-field">
      <legend>{t('emergency.chain.timing')}</legend>
      <div className="v2-em-timing">
        {TIMING.map((x) => (
          <label key={x.key} className="v2-crud-field">
            {t(x.label)}
            <input
              type="number"
              min={x.min}
              max={x.max}
              value={chain[x.key]}
              onChange={(e) =>
                set({ [x.key]: Math.min(x.max, Math.max(x.min, Number(e.target.value) || x.min)) })
              }
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ChainForm({ s, t }: { s: EmergencySettings; t: Words }) {
  const client = useQueryClient();
  const [chain, setChain] = useState<EmergencyChain>(s.chain);
  useEffect(() => setChain(s.chain), [s.chain]);
  const save = useMutation({
    mutationFn: () => saveChain(chain),
    onSuccess: (next) => client.setQueryData(CHAIN_KEY, next),
  });
  const set = (patch: Partial<EmergencyChain>) => setChain((now) => ({ ...now, ...patch }));
  return (
    <div className="v2-em-chain">
      <People
        label={t('emergency.chain.officers')}
        ids={chain.safetyOfficers}
        people={s.people}
        onChange={(safetyOfficers) => set({ safetyOfficers })}
        t={t}
      />
      <p className="v2-sub">{t('emergency.chain.officers.sub')}</p>
      <Switches chain={chain} set={set} t={t} />
      <People
        label={t('emergency.chain.backupPeople')}
        ids={chain.backupPeople}
        people={s.people}
        onChange={(backupPeople) => set({ backupPeople })}
        t={t}
      />
      <Timings chain={chain} set={set} t={t} />
      <div>
        <Button primary disabled={save.isPending} onClick={() => save.mutate()}>
          {t('emergency.chain.save')}
        </Button>{' '}
        {save.isSuccess ? <span role="status">{t('emergency.chain.saved')}</span> : null}
        {save.isError ? <span role="alert">{t('emergency.failed')}</span> : null}
      </div>
    </div>
  );
}

/** S73 screen 5 (on the Emergencies page, plant head and admin): the chain, and who could miss an alert. */
export function EmergencyChainView() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const q = useQuery({ queryKey: CHAIN_KEY, queryFn: getChain });
  if (q.isPending) return <Skeleton blocks={3} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  return (
    <div className="v2-crud">
      <p className="v2-sub">{t('emergency.chain.sub')}</p>
      <Readiness s={q.data} t={tr} />
      <ChainForm s={q.data} t={tr} />
    </div>
  );
}
