/* eslint-disable i18next/no-literal-string -- ids, input types, tones and class names only; every visible word goes through t() */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FEEDBACK_MAX_SHOTS, type FeedbackKind, type FeedbackMineReply } from '@uptimo/shared';
import { getBrand, getMe } from '../../../api.js';
import { ApiError, useOnline } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Field } from '../../../ui/v2/close-kit.js';
import { Icon } from '../../../ui/v2/icons.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { getMine, mineKey, sendReport } from './api.js';
import {
  canSend,
  deviceLabel,
  firstLine,
  fromPage,
  KINDS,
  mineState,
  newReportKey,
} from './model.js';
import { prepareShot, type Shot } from './shots.js';
import './report.css';

/**
 * S75 Report a problem or idea (ADR 0285): pick what it is about, say it in words, add pictures, see what is sent
 * with it, send. The report is saved here at once and reaches the team's GitHub within minutes; the person's own
 * reports below say which have arrived.
 */

function KindChoice({
  kind,
  onPick,
}: {
  kind: FeedbackKind | null;
  onPick: (k: FeedbackKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="v2-report-kinds">
      <legend className="v2-h3">{t('feedback.kind.legend')}</legend>
      {KINDS.map((k) => (
        <label key={k} className="v2-report-kind" data-on={kind === k ? 'true' : undefined}>
          <input
            type="radio"
            name="report-kind"
            value={k}
            checked={kind === k}
            onChange={() => onPick(k)}
          />
          <span className="v2-report-kind-words">
            <span className="v2-report-kind-name">{t(`feedback.kind.${k}`)}</span>
            <span className="v2-sub">{t(`feedback.kind.${k}.hint`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Thumbs({ shots, setShots }: { shots: Shot[]; setShots: (s: Shot[]) => void }) {
  const { t } = useTranslation();
  if (shots.length === 0) return null;
  return (
    <ul className="v2-report-shots">
      {shots.map((shot, i) => (
        <li key={shot.id}>
          <img src={shot.url} alt={t('feedback.shots.alt', { n: i + 1 })} />
          <button
            type="button"
            className="v2-icon-btn v2-report-shot-remove"
            aria-label={t('feedback.shots.remove', { n: i + 1 })}
            onClick={() => setShots(shots.filter((s) => s.id !== shot.id))}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

function Pictures({ shots, setShots }: { shots: Shot[]; setShots: (s: Shot[]) => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (files: File[]) => {
    setProblem('');
    setBusy(true);
    const next = [...shots];
    for (const file of files) {
      if (next.length >= FEEDBACK_MAX_SHOTS) {
        setProblem(t('feedback.shots.full', { max: FEEDBACK_MAX_SHOTS }));
        break;
      }
      const shot = await prepareShot(file);
      if (shot === 'not-picture') setProblem(t('feedback.shots.notPicture', { name: file.name }));
      else if (shot === 'too-big') setProblem(t('feedback.shots.tooBig', { name: file.name }));
      else next.push(shot);
    }
    setShots(next);
    setBusy(false);
  };
  return (
    <section className="v2-stack v2-report-gap">
      <h2 className="v2-h3">{t('feedback.shots.title')}</h2>
      <p className="v2-sub">{t('feedback.shots.hint', { max: FEEDBACK_MAX_SHOTS })}</p>
      <Thumbs shots={shots} setShots={setShots} />
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept="image/*"
        aria-label={t('feedback.shots.add')}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void add(files);
        }}
      />
      <div>
        <Button
          tier="secondary"
          disabled={busy || shots.length >= FEEDBACK_MAX_SHOTS}
          onClick={() => input.current?.click()}
        >
          {t('feedback.shots.add')}
        </Button>
      </div>
      {problem ? (
        <p className="v2-sub" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

function SentWith({
  page,
  device,
  mine,
}: {
  page: string | null;
  device: string;
  mine?: FeedbackMineReply;
}) {
  const { t } = useTranslation();
  const ctx = mine?.context;
  const none = t('feedback.with.none');
  const rows: [string, string][] = [
    [t('feedback.with.page'), page ?? none],
    [
      t('feedback.with.who'),
      ctx
        ? [ctx.name, t(`people.role.${ctx.role}` as 'people.role.admin')].filter(Boolean).join(', ')
        : none,
    ],
    [t('feedback.with.plant'), ctx?.plant ?? none],
    [t('feedback.with.version'), ctx?.appVersion ?? none],
    [t('feedback.with.device'), device],
  ];
  return (
    <section className="v2-stack v2-report-gap">
      <h2 className="v2-h3">{t('feedback.with.title')}</h2>
      <p className="v2-sub">{t('feedback.with.hint')}</p>
      <dl className="v2-report-facts">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Mine({ read }: { read: ReturnType<typeof useQuery<FeedbackMineReply>> }) {
  const { t, i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  });
  return (
    <section className="v2-card v2-pad v2-stack v2-report-gap" aria-labelledby="report-mine">
      <h2 id="report-mine" className="v2-h2">
        {t('feedback.mine.title')}
      </h2>
      {read.isError ? <ErrorState onRetry={() => void read.refetch()} /> : null}
      {read.isPending ? <Skeleton blocks={1} /> : null}
      {read.data && read.data.rows.length === 0 ? (
        <p className="v2-sub">{t('feedback.mine.empty')}</p>
      ) : null}
      {read.data && read.data.rows.length > 0 ? (
        <ul className="v2-report-mine">
          {read.data.rows.map((row) => {
            const state = mineState(row);
            return (
              <li key={row.id}>
                <span className="v2-report-mine-text">
                  <span className="v2-report-kind-name">{firstLine(row.description)}</span>
                  <span className="v2-sub">
                    {t(`feedback.kind.${row.kind}`)} · {when.format(new Date(row.createdAt))}
                    {row.shots > 0 ? ` · ${t('feedback.mine.pictures', { count: row.shots })}` : ''}
                  </span>
                </span>
                <span className={`v2-pill v2-pill-${state.tone}`}>
                  {t(state.key, { n: state.n })}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function Done({
  back,
  sending,
  onAnother,
}: {
  back: string | null;
  sending: boolean;
  onAnother: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <section className="v2-card v2-pad v2-stack v2-report-gap" role="status">
      <h2 className="v2-h2 v2-report-done">
        <span className="v2-report-done-icon">
          <Icon name="check" size={16} />
        </span>
        {t('feedback.done.title')}
      </h2>
      <p className="v2-sub">{t(sending ? 'feedback.done.body' : 'feedback.done.waiting')}</p>
      <div className="v2-report-actions">
        {back ? (
          <Button tier="secondary" onClick={() => navigate(back)}>
            {t('feedback.done.back')}
          </Button>
        ) : null}
        <Button onClick={onAnother}>{t('feedback.done.another')}</Button>
      </div>
    </section>
  );
}

function useDevice(): string {
  const [label] = useState(() =>
    typeof navigator === 'undefined'
      ? ''
      : deviceLabel(navigator.userAgent, window.innerWidth, window.innerHeight),
  );
  return label;
}

function Words({
  kind,
  text,
  setText,
}: {
  kind: FeedbackKind | null;
  text: string;
  setText: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field id="report-text" label={t('feedback.text.label')}>
      <textarea
        id="report-text"
        rows={5}
        maxLength={4000}
        placeholder={t(`feedback.text.${kind ?? 'bug'}`)}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </Field>
  );
}

function SendRow(p: {
  online: boolean;
  ready: boolean;
  busy: boolean;
  failed: string | null;
  onSend: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {p.failed ? <Notice tone="loss" title={t('feedback.failed', { reason: p.failed })} /> : null}
      {!p.online ? <p className="v2-sub">{t('feedback.offline')}</p> : null}
      <div className="v2-report-actions">
        <Button primary disabled={!p.ready} onClick={p.onSend}>
          {p.busy ? t('feedback.sending') : t('feedback.send')}
        </Button>
      </div>
    </>
  );
}

/** Picture previews are freed when the page closes; one removed earlier is freed by the browser with the page. */
function useFreeOnClose(shots: Shot[]) {
  const shown = useRef(shots);
  shown.current = shots;
  useEffect(() => () => shown.current.forEach((s) => URL.revokeObjectURL(s.url)), []);
}

function ReportForm({ page }: { page: string | null }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnline();
  const device = useDevice();
  const read = useQuery({ queryKey: mineKey, queryFn: getMine });
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [text, setText] = useState('');
  const [shots, setShots] = useState<Shot[]>([]);
  const [key, setKey] = useState(newReportKey);
  const send = useMutation({
    mutationFn: () =>
      sendReport({
        clientKey: key,
        kind: kind ?? 'bug',
        description: text.trim(),
        page,
        device: device || null,
        shots: shots.map((s) => ({ data: s.data })),
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: mineKey }),
  });
  useFreeOnClose(shots);
  const another = () => {
    setKind(null);
    setText('');
    setShots([]);
    setKey(newReportKey());
    send.reset();
  };
  const ready = canSend({ kind, text, shots: shots.length }, online, send.isPending);
  const failed = send.isError
    ? send.error instanceof ApiError
      ? send.error.message
      : t('feedback.offline')
    : null;
  return (
    <>
      {send.isSuccess ? (
        <Done back={page} sending={read.data?.context.sending ?? false} onAnother={another} />
      ) : (
        <section className="v2-card v2-pad v2-stack v2-report-form">
          <KindChoice kind={kind} onPick={setKind} />
          <Words kind={kind} text={text} setText={setText} />
          <Pictures shots={shots} setShots={setShots} />
          <SentWith page={page} device={device} mine={read.data} />
          <SendRow
            online={online}
            ready={ready}
            busy={send.isPending}
            failed={failed}
            onSend={() => send.mutate()}
          />
        </section>
      )}
      <Mine read={read} />
    </>
  );
}

export function ReportRoute() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('guide', role);
  return (
    <WhoContext.Provider value={{ role, company: brand || t('analytics.title') }}>
      <EntityShell nav={nav} title={t('feedback.title')}>
        <div className="v2-stack v2-report-page">
          <p className="v2-sub v2-report-lede">{t('feedback.sub')}</p>
          <ReportForm page={fromPage(params.get('from'))} />
        </div>
      </EntityShell>
    </WhoContext.Provider>
  );
}
