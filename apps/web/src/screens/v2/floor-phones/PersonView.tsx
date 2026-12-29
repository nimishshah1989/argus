/* eslint-disable i18next/no-literal-string -- routes, class names and data attributes only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { FloorPersonLog } from '@uptimo/shared';
import { holds } from '../../../data/index.js';
import { Button, PageActions, tierClass } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { downloadExport, getPerson, personKey, unlinkPhone } from './api.js';
import { Crumb, useRole } from './Frame.js';
import {
  dayMonth,
  dayName,
  linkPath,
  personPath,
  shiftDay,
  shiftWord,
  type Words,
} from './model.js';
import { DayFigures, DayLog, ShiftBar } from './PersonParts.js';

type Log = FloorPersonLog;

function facts(log: Log, t: Words): [string, string][] {
  const p = log.phone!;
  const linked = p.linkedAt ? dayMonth(p.linkedAt, log.timeZone) : '–';
  const off = p.clockOffsetS === null ? null : Math.round(Math.abs(p.clockOffsetS) / 60);
  return [
    ['model', p.model ?? '–'],
    ['android', p.android ?? '–'],
    ['app', p.appVersion ?? '–'],
    ['linked', p.linkedBy ? t('fphone.phone.linkedBy', { day: linked, name: p.linkedBy }) : linked],
    ['clock', off ? t('fphone.phone.clockOff', { minutes: off }) : t('fphone.phone.clockOk')],
  ];
}

function PhoneCard({ log, canManage, t }: { log: Log; canManage: boolean; t: Words }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const unlink = useMutation({
    mutationFn: () => unlinkPhone(log.phone!.id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['floor-phones'] }),
  });
  const [sure, setSure] = useState(false);
  return (
    <Panel title={t('fphone.phone.title')}>
      {log.phone ? (
        <dl className="v2-fp-facts">
          {facts(log, t).map(([key, value]) => (
            <div key={key}>
              <dt>{t(`fphone.phone.${key}`)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div>
            <dt>{t('fphone.phone.installs')}</dt>
            <dd>
              {log.installs} <span className="v2-fp-why">{t('fphone.phone.installsHint')}</span>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="v2-sub">{t('fphone.phone.none')}</p>
      )}
      {canManage ? (
        <>
          <div className="v2-fp-actions">
            <Button tier="secondary" onClick={() => navigate(linkPath(log.person.id))}>
              {t('fphone.phone.linkNew')}
            </Button>
            {log.phone && !sure ? (
              <Button tier="ghost" onClick={() => setSure(true)}>
                <span className="v2-fp-danger">{t('fphone.phone.unlink')}</span>
              </Button>
            ) : null}
          </div>
          {log.phone && sure ? (
            <div className="v2-fp-actions">
              <p className="v2-fp-why">{t('fphone.phone.unlinkSure')}</p>
              <Button tier="ghost" disabled={unlink.isPending} onClick={() => unlink.mutate()}>
                <span className="v2-fp-danger">{t('fphone.phone.unlink')}</span>
              </Button>
              <Button small onClick={() => setSure(false)}>
                {t('fphone.note.cancel')}
              </Button>
            </div>
          ) : null}
          <p className="v2-fp-foot">{t('fphone.phone.unlinkHint')}</p>
          <ErrorNotice
            error={unlink.error ? t('fphone.error', { message: unlink.error.message }) : ''}
          />
        </>
      ) : null}
    </Panel>
  );
}

function MonthCard({ log, t }: { log: Log; t: Words }) {
  const m = log.month;
  return (
    <Panel title={t('fphone.month.title')}>
      <p className="v2-sub">
        {t('fphone.month.text', {
          days: m.daysStarted,
          left: m.leftWithoutCode,
          quiet: m.quietAlerts,
          minutes: m.quietMinutes,
          off: m.protectionOff,
        })}
      </p>
    </Panel>
  );
}

function Head({ log, t }: { log: Log; t: Words }) {
  const navigate = useNavigate();
  const shift = shiftWord(log.shift, log.timeZone, t);
  const line = [log.person.cell, shift, dayName(log.day)].filter(Boolean).join(' · ');
  const go = (by: number) => navigate(personPath(log.person.id, shiftDay(log.day, by)));
  return (
    <div>
      <Crumb />
      <h2 className="v2-h2">{t('fphone.person.title', { name: log.person.name })}</h2>
      <p className="v2-sub">
        {line}{' '}
        <span className="v2-fp-daynav">
          <button
            type="button"
            className={tierClass('tertiary', true)}
            aria-label={t('fphone.person.prev')}
            onClick={() => go(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className={tierClass('tertiary', true)}
            aria-label={t('fphone.person.next')}
            onClick={() => go(1)}
          >
            ›
          </button>
        </span>
      </p>
    </div>
  );
}

/** S77: one person's floor phone for a plant day, as a full page. */
export function PersonView() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const role = useRole();
  const { id = '' } = useParams();
  const day = useSearchParams()[0].get('day') ?? undefined;
  const [error, setError] = useState('');
  const log = useQuery({
    queryKey: personKey(id, day),
    queryFn: () => getPerson(id, day),
    refetchInterval: 30_000,
  });
  if (log.isPending) return <Skeleton blocks={3} />;
  if (log.isError) return <ErrorState onRetry={() => void log.refetch()} />;
  const data = log.data;
  const excel = () =>
    downloadExport(data.day, data.day, id).catch((e: Error) =>
      setError(tr('fphone.error', { message: e.message })),
    );
  return (
    <div className="v2-crud v2-fp-page">
      <PageActions context={<Head log={data} t={tr} />}>
        <Button primary icon="download" onClick={() => void excel()}>
          {t('fphone.excel')}
        </Button>
      </PageActions>
      <ErrorNotice error={error} />
      <DayFigures log={data} t={tr} />
      <div className="v2-fp-person">
        <div className="v2-fp-stack">
          <ShiftBar log={data} t={tr} />
          <DayLog log={data} canNote={holds(role, 'floor.manage')} t={tr} />
        </div>
        <div className="v2-fp-stack">
          <PhoneCard log={data} canManage={holds(role, 'floor.manage')} t={tr} />
          <MonthCard log={data} t={tr} />
        </div>
      </div>
    </div>
  );
}
