/* eslint-disable i18next/no-literal-string -- notice tones, query keys and placeholder patterns only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { canSeeDiagnosis } from '@uptimo/domain';
import { getDiagnosis, type DiagnosisReply, type Me } from '../../../../api.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { Panel } from '../../../../ui/v2/panel.js';

type Ready = NonNullable<DiagnosisReply['diagnosis']>;

/**
 * Model text keeps the redactor's placeholders (D22 §5). They are shown as words, never turned back into names:
 * `[P3]` reads "a colleague", `[PLANT]` "the plant", `[PHONE]` "a phone number".
 */
export function plain(text: string, t: TFunction): string {
  return text
    .replace(/\[P\d+\]/g, t('diagnosis.colleague'))
    .replace(/\[PLANT\]/g, t('diagnosis.plant'))
    .replace(/\[PHONE\]/g, t('diagnosis.phone'));
}

/** Who sees the card: supervisors, heads, the plant head and admin (the route says 403 to anyone else). */
export function seesDiagnosis(me: Pick<Me, 'role'> | undefined): boolean {
  return (
    me !== undefined &&
    canSeeDiagnosis({ role: me.role as Parameters<typeof canSeeDiagnosis>[0]['role'] })
  );
}

function Evidence({ evidence, isGuess }: Ready['candidates'][number]): ReactNode {
  const { t } = useTranslation();
  if (isGuess || evidence.length === 0) return t('diagnosis.guess');
  return evidence.map((e, i) => (
    <span key={e.ticketId}>
      {i > 0 ? ', ' : null}
      <Link to={`/desk/${e.ticketId}`}>{e.ref}</Link>
    </span>
  ));
}

/** A ready diagnosis, in the order slice 72c fixes: lockout line, safety box, AI note, causes, coverage. */
export function DiagnosisBody({ d }: { d: Ready }): ReactNode {
  const { t } = useTranslation();
  const c = d.coverage;
  return (
    <div className="v2-stack v2-ticket-gap-sm">
      <Notice tone="neutral" icon="alert" title={t('diagnosis.lockoutTitle')}>
        {t('diagnosis.lockout')}
      </Notice>
      {d.safetyFlagged ? (
        <Notice tone="loss" title={t('diagnosis.safety')}>
          {plain(d.safetyReason, t)}
          {d.safetyWords.length > 0
            ? ` ${t('diagnosis.safetyWords', { words: d.safetyWords.join(', ') })}`
            : null}
        </Notice>
      ) : null}
      <p className="v2-sub">{t(d.sample ? 'diagnosis.sampleNote' : 'diagnosis.aiNote')}</p>
      {d.candidates.length === 0 ? (
        <p className="v2-sub">{t('diagnosis.none')}</p>
      ) : (
        <ol className="v2-stack v2-ticket-gap-sm">
          {d.candidates.map((cand, i) => (
            <li key={i}>
              <span className="v2-h3">{plain(cand.cause, t)}</span>
              <dl className="v2-facts">
                <div>
                  <dt className="v2-sub">{t('diagnosis.evidence')}</dt>
                  <dd>
                    <Evidence {...cand} />
                  </dd>
                </div>
                <div>
                  <dt className="v2-sub">{t('diagnosis.firstCheck')}</dt>
                  <dd>{plain(cand.firstCheck, t)}</dd>
                </div>
                <div>
                  <dt className="v2-sub">{t('diagnosis.expectedFix')}</dt>
                  <dd>{plain(cand.expectedFix, t)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
      )}
      <p className="v2-sub">{t('diagnosis.coverage', { ...c })}</p>
      {c.templatesLeftOut > 0 ? (
        <p className="v2-sub">{t('diagnosis.templates', { count: c.templatesLeftOut })}</p>
      ) : null}
    </div>
  );
}

/** The card for one reply; nothing for `none` (a missing suggestion never blocks anyone). */
export function DiagnosisPanel({
  reply,
  forRef,
}: {
  reply: DiagnosisReply;
  /** On the Machine page: the open breakdown it belongs to. */
  forRef?: { ticketId: string; ref: string };
}): ReactNode {
  const { t } = useTranslation();
  // 'none', or a reply that is not a diagnosis at all (a mocked or old server): nothing.
  if (reply.state !== 'pending' && reply.state !== 'failed' && reply.state !== 'ready') return null;
  const sub = forRef ? t('diagnosis.forTicket', { ref: forRef.ref }) : undefined;
  return (
    <Panel title={t('diagnosis.title')} sub={sub}>
      {forRef ? (
        <Link to={`/desk/${forRef.ticketId}`} className="v2-btn v2-btn-ghost">
          {forRef.ref}
        </Link>
      ) : null}
      {reply.state === 'pending' ? <p className="v2-sub">{t('diagnosis.pending')}</p> : null}
      {reply.state === 'failed' ? <p className="v2-sub">{t('diagnosis.failed')}</p> : null}
      {reply.state === 'ready' && reply.diagnosis ? <DiagnosisBody d={reply.diagnosis} /> : null}
    </Panel>
  );
}

/**
 * The read-only "Likely causes" card (wireframe S29, slice 72c). Asks again every 5 s while the job runs. Loading,
 * an error (offline included) or no diagnosis draw nothing.
 */
export function DiagnosisCard({
  ticketId,
  forRef,
}: {
  ticketId: string;
  forRef?: { ticketId: string; ref: string };
}): ReactNode {
  const query = useQuery({
    queryKey: ['diagnosis', ticketId],
    queryFn: () => getDiagnosis(ticketId),
    refetchInterval: (q) => (q.state.data?.state === 'pending' ? 5000 : false),
  });
  // An error (offline included) hides the card, even over an answer read earlier.
  if (query.isError || !query.data) return null;
  return <DiagnosisPanel reply={query.data} forRef={forRef} />;
}
