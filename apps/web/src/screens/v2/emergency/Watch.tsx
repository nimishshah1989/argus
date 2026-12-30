/* eslint-disable i18next/no-literal-string -- routes, class names and data attributes only; every visible word goes through t() */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import type { Emergency } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { getToken } from '../../../data/index.js';
import { ACTIVE_KEY, getActive, respondTo } from './api.js';
import { audible, prime, primeOnFirstTouch, startAlarm } from './alarm.js';
import { useNow } from './hold.js';
import {
  byUrgency,
  clock,
  kindWord,
  presenceOf,
  raiserName,
  responderNames,
  rings,
  since,
  whereOf,
  type Words,
} from './model.js';
import { useFloorWords } from './words.js';
import './emergency.css';

export const RAISE_PATH = '/emergency';
export const LOG_PATH = '/analytics/emergencies';
const NO_WATCH = new Set(['/login', '/who', '/password']);
const MACHINE_PAGE = /^\/analytics\/machines\/([^/]+)/;

/** The red SOS button: on every floor screen and on a machine's page (S73 screen 1), never on the board. */
function SosButton({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  const machine = MACHINE_PAGE.exec(pathname)?.[1];
  const to = machine ? `${RAISE_PATH}?machine=${encodeURIComponent(machine)}` : RAISE_PATH;
  const place = machine ? 'desk' : 'floor';
  // The page keeps room for the button while it shows (emergency.css), so it never sits on a control.
  useEffect(() => {
    document.documentElement.dataset.sos = place;
    return () => {
      delete document.documentElement.dataset.sos;
    };
  }, [place]);
  return (
    <Link to={to} className="v2-sos" data-place={place} aria-label={t('emergency.sos.label')}>
      {t('emergency.sos')}
    </Link>
  );
}

const showsSos = (pathname: string, role: string | undefined) =>
  role !== 'board' && (pathname.startsWith('/floor') || MACHINE_PAGE.test(pathname));

function useRespond() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => respondTo(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ACTIVE_KEY }),
  });
}

/** Screen 2: the whole screen, red, with the alarm, until "I'm going" or "Seen". */
function AlertOverlay(p: { e: Emergency; now: number; onSeen: () => void; t: Words }) {
  const { e, t } = p;
  const word = useFloorWords();
  const respond = useRespond();
  const [sound, setSound] = useState(audible());
  return (
    <div
      className="v2-em-alert"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="v2-em-alert-title"
      data-kind={e.kind}
      onPointerDown={() => {
        prime();
        setSound(true);
      }}
    >
      <h2 id="v2-em-alert-title" className="v2-em-alert-title">
        {kindWord(e.kind, t)} · {whereOf(e, t)}
      </h2>
      <p>
        {t('emergency.alert.raisedBy', {
          name: raiserName(e, t),
          time: clock(e.raisedAt),
          ago: since(e.raisedAt, p.now),
        })}
      </p>
      <p>
        {e.responders.length > 0
          ? t('emergency.alert.responding', { names: responderNames(e) })
          : t('emergency.alert.nobody')}
      </p>
      {e.me.mayRespond ? (
        <button
          type="button"
          className="v2-em-going"
          disabled={respond.isPending}
          onClick={() => respond.mutate(e.id)}
        >
          {word.going}
        </button>
      ) : null}
      {respond.isError ? <p role="alert">{t('emergency.failed')}</p> : null}
      <div className="v2-em-alert-more">
        <button type="button" className="v2-em-quiet" onClick={p.onSeen}>
          {t('emergency.alert.seen')}
        </button>
        {e.me.mayClose ? (
          <Link className="v2-em-quiet" to={`${LOG_PATH}/${e.id}`} onClick={p.onSeen}>
            {t('emergency.alert.open')}
          </Link>
        ) : null}
      </div>
      {sound ? null : <p className="v2-em-tap">{t('emergency.alert.tapForSound')}</p>}
    </div>
  );
}

/** Screen 3: the wall board turns red over the normal board, with no sound, until it is closed. */
function BoardOverlay({ e, now, t }: { e: Emergency; now: number; t: Words }) {
  return (
    <div className="v2-em-board" role="alert" data-kind={e.kind}>
      <h2 className="v2-em-board-title">
        {t('emergency.board.title', { kind: kindWord(e.kind, t), where: whereOf(e, t) })}
      </h2>
      <p>
        {t('emergency.board.sub', {
          time: clock(e.raisedAt),
          name: raiserName(e, t),
          responding:
            e.responders.length > 0
              ? t('emergency.alert.responding', { names: responderNames(e) })
              : t('emergency.alert.nobody'),
          ago: since(e.raisedAt, now),
        })}
      </p>
    </div>
  );
}

/** Everyone else signed in: a red strip above the page, so nobody using the app misses an open emergency. */
function Strip({ e, now, t, sos }: { e: Emergency; now: number; t: Words; sos: string | null }) {
  const respond = useRespond();
  const words = t('emergency.banner', {
    kind: kindWord(e.kind, t),
    where: whereOf(e, t),
    ago: since(e.raisedAt, now),
  });
  return (
    <div className="v2-em-strip" role="alert" data-kind={e.kind} data-sos={sos ?? undefined}>
      {e.me.mayClose ? <Link to={`${LOG_PATH}/${e.id}`}>{words}</Link> : <span>{words}</span>}
      {e.me.mayRespond && !e.me.responded ? (
        <button type="button" disabled={respond.isPending} onClick={() => respond.mutate(e.id)}>
          {t('emergency.respond')}
        </button>
      ) : null}
    </div>
  );
}

/** Rings while any emergency still waits for this person; stops on answer, "Seen" or close. */
function useAlarm(on: boolean) {
  useEffect(() => (on ? startAlarm() : undefined), [on]);
}

/**
 * Above every page of a signed-in phone (ADR 0185): polls the open emergencies every few seconds, rings and shows
 * the full-screen alert to whoever it is waiting for, turns the board red, and puts the SOS button on floor pages.
 */
export function EmergencyWatch() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const watching = getToken() !== null && !NO_WATCH.has(pathname);
  const role = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: watching }).data?.user.role;
  const active = useQuery({
    queryKey: ACTIVE_KEY,
    queryFn: getActive,
    enabled: watching,
    refetchInterval: (q) => (q.state.data?.pollSeconds ?? 5) * 1000,
    refetchIntervalInBackground: true,
  });
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const now = useNow();
  useEffect(() => primeOnFirstTouch(), []);
  const raisingHere = pathname === RAISE_PATH;
  const rows = useMemo(
    () =>
      byUrgency(
        (active.data?.emergencies ?? []).map((e) => ({
          e,
          presence: presenceOf(e, { role, seen, raisingHere }),
        })),
      ),
    [active.data, role, seen, raisingHere],
  );
  useAlarm(rings(rows.map((row) => row.presence)));
  if (!watching) return null;
  const tr = t as unknown as Words;
  const top = rows[0];
  const sos = showsSos(pathname, role) ? (MACHINE_PAGE.test(pathname) ? 'desk' : 'floor') : null;
  return (
    <>
      {rows
        .filter((row) => row.presence === 'strip')
        .map((row) => (
          <Strip key={row.e.id} e={row.e} now={now} t={tr} sos={sos} />
        ))}
      {top?.presence === 'board' ? <BoardOverlay e={top.e} now={now} t={tr} /> : null}
      {top?.presence === 'alert' ? (
        <AlertOverlay
          e={top.e}
          now={now}
          t={tr}
          onSeen={() => setSeen((before) => new Set([...before, top.e.id]))}
        />
      ) : null}
      {sos ? <SosButton pathname={pathname} /> : null}
    </>
  );
}
