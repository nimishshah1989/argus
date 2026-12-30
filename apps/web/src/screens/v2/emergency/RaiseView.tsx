import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EMERGENCY_PICKABLE, type EmergencyDetail } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { Button } from '../../../ui/v2/button.js';
import {
  ACTIVE_KEY,
  detailKey,
  getEmergency,
  markMistake,
  pickKind,
  raiseEmergency,
} from './api.js';
import { prime } from './alarm.js';
import { useHold, useNow } from './hold.js';
import { clock, newPressKey, responderNames, type Words } from './model.js';
import { useFloorWords } from './words.js';
import './emergency.css';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where the press comes from: the machine page's machine, else the login's own cell. */
function useWhere() {
  const [params] = useSearchParams();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const machine = params.get('machine');
  return {
    machineId: machine && UUID.test(machine) ? machine : null,
    cell: params.get('cell') || me?.cell || null,
  };
}

/** The big round button: hold it 3 s; the ring fills while held. */
function HoldButton({ onDone, busy }: { onDone: () => void; busy: boolean }) {
  const { t } = useTranslation();
  const word = useFloorWords();
  const { holding, handlers } = useHold(() => {
    prime();
    onDone();
  }, busy);
  return (
    <button
      type="button"
      className="v2-em-hold"
      data-holding={holding || undefined}
      aria-label={word.hold}
      aria-busy={busy || undefined}
      {...handlers}
    >
      <svg className="v2-em-ring" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="46" pathLength="100" />
      </svg>
      <span className="v2-em-hold-word">{busy ? t('emergency.hold.sending') : word.hold}</span>
    </button>
  );
}

/** The four types, as big buttons; the chosen one is filled. */
function Kinds(p: { now: string; busy: boolean; onPick: (kind: string) => void }) {
  const word = useFloorWords();
  return (
    <div className="v2-em-kinds">
      {EMERGENCY_PICKABLE.map((k) => (
        <button
          key={k}
          type="button"
          className="v2-em-kind"
          data-kind={k}
          aria-pressed={p.now === k}
          disabled={p.busy}
          onClick={() => p.onPick(k)}
        >
          {word[k]}
        </button>
      ))}
    </div>
  );
}

/** After the alert is out: what it is, who is coming, and "pressed by mistake" for 15 s. */
function Sent({ detail, t }: { detail: EmergencyDetail; t: Words }) {
  const word = useFloorWords();
  const client = useQueryClient();
  const id = detail.emergency.id;
  const live = useQuery({
    queryKey: detailKey(id),
    queryFn: () => getEmergency(id),
    initialData: detail,
    refetchInterval: 5000,
  }).data;
  const e = live.emergency;
  const settle = (next: EmergencyDetail) => {
    client.setQueryData(detailKey(id), next);
    void client.invalidateQueries({ queryKey: ACTIVE_KEY });
  };
  const kind = useMutation({ mutationFn: (k: string) => pickKind(id, k), onSuccess: settle });
  const mistake = useMutation({ mutationFn: () => markMistake(id), onSuccess: settle });
  const now = useNow();
  const mayUndo =
    e.status === 'open' && e.me.mistakeUntil !== null && Date.parse(e.me.mistakeUntil) > now;
  if (e.outcome === 'mistake') return <p className="v2-em-big">{t('emergency.mistake.done')}</p>;
  return (
    <>
      <p className="v2-em-sent" role="status">
        <strong>{word.sent}</strong>
        <span>{t('emergency.sentAt', { time: clock(e.raisedAt) })}</span>
      </p>
      <p>{t('emergency.kind.ask')}</p>
      <Kinds now={e.kind} busy={kind.isPending} onPick={(k) => kind.mutate(k)} />
      <p className="v2-em-help" role="status">
        {e.responders.length > 0
          ? t('emergency.help.coming', {
              name: responderNames(e),
              time: clock(e.firstResponseAt ?? e.raisedAt),
            })
          : t('emergency.help.waiting')}{' '}
        · {t('emergency.alerted', { count: e.alertedCount })}
      </p>
      {mayUndo ? (
        <div>
          <Button disabled={mistake.isPending} onClick={() => mistake.mutate()}>
            {word.mistake}
          </Button>
          <p className="v2-sub">{t('emergency.mistake.help', { seconds: 15 })}</p>
        </div>
      ) : null}
    </>
  );
}

/** S73 screen 1 (`/emergency`): hold to raise; NOT SENT in red when the phone could not reach the server. */
export function RaiseView() {
  const { t } = useTranslation();
  const word = useFloorWords();
  const navigate = useNavigate();
  const where = useWhere();
  const key = useRef(newPressKey());
  const raise = useMutation({
    mutationFn: () => raiseEmergency({ clientKey: key.current, ...where }),
  });
  return (
    <main className="v2-em-page">
      <h1 className="v2-em-title">{word.title}</h1>
      {raise.isSuccess ? (
        <Sent detail={raise.data} t={t as unknown as Words} />
      ) : (
        <>
          <HoldButton busy={raise.isPending} onDone={() => raise.mutate()} />
          <p className="v2-em-help">{t('emergency.hold.help')}</p>
          <p className="v2-sub">
            {t('emergency.where')}: {where.cell ?? t('emergency.where.none')}
          </p>
          {raise.isError ? (
            <div className="v2-em-failed" role="alert">
              <strong>{word.notSent}</strong>
              <span>{t('emergency.notSent.help')}</span>
            </div>
          ) : null}
        </>
      )}
      <Button onClick={() => navigate(-1)}>
        {raise.isSuccess ? t('emergency.leave') : word.cancel}
      </Button>
    </main>
  );
}

/**
 * Where a tapped emergency push lands (`/emergency/alert`): the full-screen alert of the watch covers it; once
 * answered or seen, this page leads back to work. It never offers the hold button, so a tap cannot raise a second one.
 */
export function AlertLanding() {
  const { t } = useTranslation();
  const word = useFloorWords();
  const navigate = useNavigate();
  return (
    <main className="v2-em-page">
      <h1 className="v2-em-title">{word.title}</h1>
      <p className="v2-em-help">{t('emergency.landing')}</p>
      <Button primary onClick={() => navigate('/', { replace: true })}>
        {t('emergency.leave')}
      </Button>
    </main>
  );
}
