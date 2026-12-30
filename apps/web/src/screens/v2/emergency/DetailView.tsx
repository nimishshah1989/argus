/* eslint-disable i18next/no-literal-string -- routes, class names and outcome keys only; every visible word goes through t() */
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  EMERGENCY_CLOSE_OUTCOMES,
  type Emergency,
  type EmergencyClose,
  type EmergencyDetail,
} from '@uptimo/shared';
import { BackButton } from '../../../ui/v2/back-button.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { ACTIVE_KEY, closeEmergency, detailKey, getEmergency, LOG_KEY, respondTo } from './api.js';
import {
  clock,
  dayTime,
  eventLine,
  kindWord,
  outcomeWord,
  raiserName,
  whereOf,
  type Words,
} from './model.js';

const LOG = '/analytics/emergencies';

function useSettle(id: string) {
  const client = useQueryClient();
  return (next: EmergencyDetail) => {
    client.setQueryData(detailKey(id), next);
    void client.invalidateQueries({ queryKey: ACTIVE_KEY });
    void client.invalidateQueries({ queryKey: LOG_KEY });
  };
}

/** A row of radio buttons under its question. */
function Radios<K extends string>(p: {
  legend: string;
  name: string;
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <fieldset>
      <legend>{p.legend}</legend>
      {p.options.map((o) => (
        <label key={o.key} className="v2-target">
          <input
            type="radio"
            name={p.name}
            checked={p.value === o.key}
            onChange={() => p.onChange(o.key)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

/** Close: what happened, was anyone hurt, and a note (required); a closer only (S73 screen 4). */
function CloseForm({ e, t }: { e: Emergency; t: Words }) {
  const [outcome, setOutcome] = useState<EmergencyClose['outcome']>('handled');
  const [injured, setInjured] = useState(false);
  const [note, setNote] = useState('');
  const close = useMutation({
    mutationFn: () => closeEmergency(e.id, { outcome, injured, note }),
    onSuccess: useSettle(e.id),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim()) close.mutate();
  };
  return (
    <form className="v2-card v2-pad v2-em-close" onSubmit={submit}>
      <h2 className="v2-h2">{t('emergency.close.title')}</h2>
      <p className="v2-sub">{t('emergency.close.who')}</p>
      <Radios
        legend={t('emergency.close.outcome')}
        name="outcome"
        options={EMERGENCY_CLOSE_OUTCOMES.map((o) => ({
          key: o,
          label: t(`emergency.outcome.${o}`),
        }))}
        value={outcome}
        onChange={setOutcome}
      />
      <Radios
        legend={t('emergency.close.injured')}
        name="injured"
        options={[
          { key: 'no', label: t('emergency.no') },
          { key: 'yes', label: t('emergency.yes') },
        ]}
        value={injured ? 'yes' : 'no'}
        onChange={(v) => setInjured(v === 'yes')}
      />
      <label className="v2-crud-field">
        {t('emergency.close.note')}
        <textarea
          required
          maxLength={500}
          value={note}
          placeholder={t('emergency.close.notePlaceholder')}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {close.isError ? <p role="alert">{t('emergency.failed')}</p> : null}
      <div>
        <button
          type="submit"
          className="v2-btn v2-btn-primary"
          disabled={close.isPending || !note.trim()}
        >
          {t('emergency.close.submit')}
        </button>
      </div>
    </form>
  );
}

function Head({ e, t }: { e: Emergency; t: Words }) {
  const respond = useMutation({ mutationFn: () => respondTo(e.id), onSuccess: useSettle(e.id) });
  return (
    <>
      <BackButton home={LOG} homeLabel={t('emergency.detail.back')} />
      <h2 className="v2-h2" data-kind={e.kind}>
        {t('emergency.detail.title', { kind: kindWord(e.kind, t), date: dayTime(e.raisedAt) })} ·{' '}
        {whereOf(e, t)}
      </h2>
      {e.status === 'open' ? (
        <Notice
          tone="loss"
          title={t('emergency.raisedByShort', { name: raiserName(e, t), time: clock(e.raisedAt) })}
          action={
            e.me.mayRespond && !e.me.responded ? (
              <Button primary disabled={respond.isPending} onClick={() => respond.mutate()}>
                {t('emergency.respond')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <p className="v2-sub">
          {outcomeWord(e, t)} ·{' '}
          {e.closedAt ? t('emergency.closed', { time: clock(e.closedAt) }) : ''}
        </p>
      )}
    </>
  );
}

/** One emergency: who pressed, every round and who was told, the type, who responded, and the close. */
export function DetailBody({ id }: { id: string }) {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const one = useQuery({
    queryKey: detailKey(id),
    queryFn: () => getEmergency(id),
    refetchInterval: 5000,
  });
  if (one.isPending) return <Skeleton blocks={3} />;
  if (one.isError) return <ErrorState onRetry={() => void one.refetch()} />;
  const { emergency: e, timeline } = one.data;
  return (
    <div className="v2-crud">
      <Head e={e} t={tr} />
      <ol className="v2-card v2-pad v2-em-timeline">
        {timeline.map((event, i) => (
          <li key={`${event.at}-${i}`}>
            <time dateTime={event.at}>{clock(event.at)}</time>
            <span>
              {eventLine(event, tr)}
              {event.told && event.told.length > 0 ? (
                <small className="v2-sub block">
                  {t('emergency.event.alerted.names', { names: event.told.join(', ') })}
                </small>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {e.status === 'closed' && e.note ? <p>“{e.note}”</p> : null}
      {e.me.mayClose ? <CloseForm e={e} t={tr} /> : null}
    </div>
  );
}
