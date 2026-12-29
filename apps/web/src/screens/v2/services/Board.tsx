import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  SERVICE_GROUPS,
  kindsOfGroup,
  type AssetRegisterReply,
  type ServiceGroup,
  type ServiceRemindReply,
  type ServiceTypeReply,
} from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import {
  addServiceType,
  changeServiceType,
  errorText,
  saveRemind,
  useRefreshServices,
} from './api.js';
import { serviceCounts, typesOfGroup } from './model.js';
import './services.css';

/**
 * The top of Settings > Services (S82, ADR 0343): one card per heading (AMC and warranty, Legal test, Calibration)
 * with the company's own types, a way to add one, and how many days ahead its lines remind. Dates live on machines.
 */

function TypeRow({ type, machines }: { type: ServiceTypeReply; machines: number }) {
  const { t } = useTranslation();
  const refresh = useRefreshServices();
  const flip = useMutation({
    mutationFn: () => changeServiceType(type.id, { active: !type.active }),
    onSuccess: refresh,
  });
  const meta = [
    type.form ? t('services.typeForm', { form: type.form }) : null,
    type.months ? t('services.typeMonths', { months: type.months }) : null,
    type.active ? t('services.machines', { count: machines }) : t('services.off'),
  ].filter(Boolean);
  return (
    <li data-off={type.active ? undefined : ''}>
      <span className="v2-svc-name">
        {type.name}
        <span className="v2-svc-meta">{meta.join(' · ')}</span>
      </span>
      <Button tier="tertiary" small disabled={flip.isPending} onClick={() => flip.mutate()}>
        {type.active ? t('services.switchOff') : t('services.switchOn')}
      </Button>
    </li>
  );
}

function AddType({ group }: { group: ServiceGroup }) {
  const { t } = useTranslation();
  const refresh = useRefreshServices();
  const [name, setName] = useState('');
  const [form, setForm] = useState('');
  const [months, setMonths] = useState('');
  const add = useMutation({
    mutationFn: () =>
      addServiceType({
        kind: kindsOfGroup(group)[0]!,
        name: name.trim(),
        form: group === 'legal' && form.trim() ? form.trim() : null,
        months: months ? Number(months) : null,
      }),
    onSuccess: async () => {
      setName('');
      setForm('');
      setMonths('');
      await refresh();
    },
  });
  return (
    <div className="v2-svc-row v2-svc-add">
      <input
        aria-label={t('services.newType')}
        placeholder={t('services.newType')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {group === 'legal' ? (
        <input
          aria-label={t('services.form')}
          placeholder={t('services.form')}
          value={form}
          onChange={(e) => setForm(e.target.value)}
        />
      ) : null}
      {group === 'amc' ? null : (
        <input
          type="number"
          min={1}
          max={240}
          inputMode="numeric"
          aria-label={t('services.months')}
          placeholder={t('services.months')}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
        />
      )}
      <Button disabled={!name.trim() || add.isPending} onClick={() => add.mutate()}>
        {t('services.addType')}
      </Button>
      <ErrorNotice
        error={add.error ? t('services.saveError', { message: errorText(add.error) }) : ''}
      />
    </div>
  );
}

function Remind({ group, days }: { group: ServiceGroup; days: number }) {
  const { t } = useTranslation();
  const refresh = useRefreshServices();
  const [value, setValue] = useState(String(days));
  const save = useMutation({ mutationFn: (d: number) => saveRemind(group, d), onSuccess: refresh });
  const n = Number(value);
  const valid = value !== '' && Number.isInteger(n) && n >= 0 && n <= 365;
  return (
    <div className="v2-svc-row">
      <label className="v2-svc-remind">
        {t('services.remind')}
        <input
          type="number"
          min={0}
          max={365}
          inputMode="numeric"
          aria-label={t('services.remind')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {group === 'amc' ? t('services.remindDays') : t('services.remindDue')}
      </label>
      <Button
        small
        disabled={!valid || n === days || save.isPending}
        onClick={() => save.mutate(n)}
      >
        {t('services.remindSave')}
      </Button>
      {save.isSuccess && n === days ? (
        <p className="v2-sub">{t('services.remindSaved', { days })}</p>
      ) : null}
      <ErrorNotice
        error={save.error ? t('services.saveError', { message: errorText(save.error) }) : ''}
      />
    </div>
  );
}

export function ServicesBoard(p: {
  types: readonly ServiceTypeReply[];
  lines: readonly AssetRegisterReply[];
  remind: ServiceRemindReply;
}) {
  const { t } = useTranslation();
  const counts = serviceCounts(p.lines);
  return (
    <div className="v2-svc-kinds">
      {SERVICE_GROUPS.map((group) => (
        <section
          key={group}
          className="v2-card v2-pad v2-svc-kind"
          aria-label={t(`services.group.${group}`)}
        >
          <div className="v2-card-head">
            <h3 className="v2-h3">{t(`services.group.${group}`)}</h3>
            <span className="v2-sub">{t('services.lines', { count: counts.groups[group] })}</span>
          </div>
          <p className="v2-crud-hint">{t(`services.group.${group}.help`)}</p>
          <ul className="v2-svc-types">
            {typesOfGroup(p.types, group).length === 0 ? (
              <li className="v2-sub">{t('services.types.none')}</li>
            ) : null}
            {typesOfGroup(p.types, group).map((type) => (
              <TypeRow
                key={type.id}
                type={type}
                machines={counts.machinesOfType.get(type.id) ?? 0}
              />
            ))}
          </ul>
          <AddType group={group} />
          <Remind key={p.remind[group]} group={group} days={p.remind[group]} />
        </section>
      ))}
    </div>
  );
}
