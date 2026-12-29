/* eslint-disable i18next/no-literal-string -- class names and field keys only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { FloorRules } from '@uptimo/shared';
import { http } from '../../../data/index.js';
import { Button, PageActions } from '../../../ui/v2/button.js';
import { ErrorNotice, Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getRules, newKey, RULES_KEY, saveRules, type RulesReply } from './api.js';
import { Crumb } from './Frame.js';
import { dayMonth, type Words } from './model.js';
import { AddChip, Chips, NumberRule, Toggle } from './rule-parts.js';
import {
  addOnce,
  hostOf,
  packageOf,
  roleChoices,
  without,
  type MapRole,
  type RulesEdit,
} from './rules-model.js';

function Opens({ rules, set, t }: RulesEdit & { t: Words }) {
  return (
    <Panel title={t('fphone.rules.opens')}>
      <Toggle
        label={t('fphone.rules.calls')}
        hint={t('fphone.rules.always')}
        checked
        disabled
        onChange={() => undefined}
      />
      <Toggle
        label={t('fphone.rules.sms')}
        hint={t('fphone.rules.sms.hint')}
        checked={rules.allowSms}
        onChange={(v) => set({ allowSms: v })}
      />
      <Toggle
        label={t('fphone.rules.camera')}
        hint={t('fphone.rules.camera.hint')}
        checked={rules.cameraInUptimo}
        onChange={(v) => set({ cameraInUptimo: v })}
      />
      <div className="v2-fp-rule">
        <div>
          <p>{t('fphone.rules.apps')}</p>
          <p className="v2-fp-why">{t('fphone.rules.apps.hint')}</p>
        </div>
        <Chips
          items={rules.allowedPackages}
          remove={(x) => set({ allowedPackages: without(rules.allowedPackages, x) })}
          t={t}
        >
          <AddChip
            label={t('fphone.rules.appLink')}
            button={t('fphone.rules.addApp')}
            parse={packageOf}
            add={(x) => set({ allowedPackages: addOnce(rules.allowedPackages, x) })}
            t={t}
          />
        </Chips>
      </div>
      <div className="v2-fp-rule">
        <p>{t('fphone.rules.web')}</p>
        <Chips
          items={rules.webHosts}
          remove={(x) => set({ webHosts: without(rules.webHosts, x) })}
          t={t}
        >
          <AddChip
            label={t('fphone.rules.webHost')}
            button={t('fphone.rules.add')}
            parse={hostOf}
            add={(x) => set({ webHosts: addOnce(rules.webHosts, x) })}
            t={t}
          />
        </Chips>
      </div>
    </Panel>
  );
}

function Breaks({ rules, set, t }: RulesEdit & { t: Words }) {
  return (
    <Panel title={t('fphone.rules.breaks')}>
      <Toggle
        label={t('fphone.rules.area')}
        checked={rules.autoPhoneArea}
        onChange={(v) => set({ autoPhoneArea: v })}
      />
      <NumberRule
        label={t('fphone.rules.breakLength')}
        unit={t('fphone.rules.minutes')}
        value={rules.breakMinutes}
        min={1}
        max={60}
        onChange={(v) => set({ breakMinutes: v })}
      />
    </Panel>
  );
}

function Told({ rules, set, t, map }: RulesEdit & { t: Words; map: MapRole[] | undefined }) {
  const choices = roleChoices(map, (key) => t(`people.role.${key}`));
  const label = (key: string) => choices.find((c) => c.key === key)?.label ?? key;
  const left = choices.filter((c) => !rules.alertRoles.includes(c.key));
  return (
    <Panel title={t('fphone.rules.told')}>
      <NumberRule
        label={t('fphone.rules.quiet')}
        unit={t('fphone.rules.minutes')}
        value={rules.quietMinutes}
        min={5}
        max={120}
        onChange={(v) => set({ quietMinutes: v, alertQuiet: true })}
      />
      <Toggle
        label={t('fphone.rules.leftAlert')}
        checked={rules.alertLeftWithoutCode}
        onChange={(v) => set({ alertLeftWithoutCode: v })}
      />
      <Toggle
        label={t('fphone.rules.offAlert')}
        checked={rules.alertProtectionOff}
        onChange={(v) => set({ alertProtectionOff: v })}
      />
      <div className="v2-fp-rule">
        <p>{t('fphone.rules.tell')}</p>
        <Chips
          items={rules.alertRoles}
          name={label}
          remove={(x) => set({ alertRoles: without(rules.alertRoles, x) })}
          t={t}
        >
          <select
            aria-label={t('fphone.rules.tell.add')}
            value=""
            onChange={(e) =>
              e.target.value && set({ alertRoles: addOnce(rules.alertRoles, e.target.value) })
            }
          >
            <option value="">{t('fphone.rules.tell.add')}</option>
            {left.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </Chips>
      </div>
      <p className="v2-fp-foot">{t('fphone.rules.tell.note')}</p>
    </Panel>
  );
}

function KeyCard({ reply, t }: { reply: RulesReply; t: Words }) {
  const client = useQueryClient();
  const [sure, setSure] = useState(false);
  const make = useMutation({
    mutationFn: newKey,
    onSuccess: (next) => client.setQueryData(RULES_KEY, next),
  });
  const day = dayMonth(reply.key.madeAt, 'UTC');
  return (
    <Panel title={t('fphone.key.title')}>
      <p>{t('fphone.key.text', { version: reply.key.version, day })}</p>
      <div className="v2-fp-actions">
        {sure ? (
          <>
            <p className="v2-fp-why">{t('fphone.key.sure')}</p>
            <Button
              tier="secondary"
              disabled={make.isPending}
              onClick={() => {
                make.mutate();
                setSure(false);
              }}
            >
              {t('fphone.key.new')}
            </Button>
            <Button small onClick={() => setSure(false)}>
              {t('fphone.note.cancel')}
            </Button>
          </>
        ) : (
          <Button onClick={() => setSure(true)}>{t('fphone.key.new')}</Button>
        )}
        <span className="v2-fp-why">{t('fphone.key.hint')}</span>
      </div>
      <ErrorNotice error={make.error ? t('fphone.error', { message: make.error.message }) : ''} />
    </Panel>
  );
}

function RulesForm({ reply, t }: { reply: RulesReply; t: Words }) {
  const client = useQueryClient();
  const [rules, setRules] = useState<FloorRules>(reply.rules);
  const map = useQuery({
    queryKey: ['access'],
    queryFn: () => http<{ roles: MapRole[] }>('/api/v1/access'),
    retry: false,
  });
  const save = useMutation({
    mutationFn: () => saveRules(rules),
    onSuccess: (next) => client.setQueryData(RULES_KEY, next),
  });
  const set = (patch: Partial<FloorRules>) => setRules((r) => ({ ...r, ...patch }));
  return (
    <div className="v2-crud v2-fp-rules">
      <PageActions
        context={
          <div>
            <Crumb />
            <h2 className="v2-h2">{t('fphone.rulesPage.title')}</h2>
            <p className="v2-sub">{t('fphone.rulesPage.sub')}</p>
          </div>
        }
      >
        <Button primary disabled={save.isPending} onClick={() => save.mutate()}>
          {t('fphone.save')}
        </Button>
      </PageActions>
      {save.isSuccess ? <Notice tone="neutral" icon="check" title={t('fphone.saved')} /> : null}
      <ErrorNotice error={save.error ? t('fphone.error', { message: save.error.message }) : ''} />
      <Opens rules={rules} set={set} t={t} />
      <Breaks rules={rules} set={set} t={t} />
      <Told rules={rules} set={set} t={t} map={map.data?.roles} />
      <KeyCard reply={reply} t={t} />
    </div>
  );
}

/** S79: the company's rules for every linked phone, and the key the codes are made with. */
export function RulesView() {
  const { t } = useTranslation();
  const reply = useQuery({ queryKey: RULES_KEY, queryFn: getRules });
  if (reply.isPending) return <Skeleton blocks={3} />;
  if (reply.isError) return <ErrorState onRetry={() => void reply.refetch()} />;
  return <RulesForm reply={reply.data} t={t as unknown as Words} />;
}
