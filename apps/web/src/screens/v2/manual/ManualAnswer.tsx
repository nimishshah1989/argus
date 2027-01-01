import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { ManualPoint, ManualQuestion } from '@uptimo/shared/manuals';
import type { ManualHit } from '@uptimo/shared/manual-library';
import { holds } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { MoreToggle } from '../../../ui/v2/more-toggle.js';
import { Notice } from '../../../ui/v2/notice.js';
import { askManual, manualQuestion, markHelped, searchMachineManuals } from './api.js';
import {
  ANSWER_WAIT_MS,
  blockState,
  pageHref,
  readable,
  withoutRepeats,
  type BlockState,
} from './model.js';
import './manual.css';

/**
 * "From the manual" (ADR 0166, S93): the manuals of one machine asked one question. The search (codes, words,
 * meaning) answers at once; a written answer is asked for beside it and shown first, with a link to each page it
 * rests on, the manual's own words folded under it. No answer: the passages open. Not covered: says so.
 */
export function ManualAnswer(p: { machineId: string; question: string; role: string | undefined }) {
  if (!p.machineId || p.question.trim().length < 2 || !holds(p.role, 'manuals.ask')) return null;
  return <Block machineId={p.machineId} question={p.question} />;
}

function Block(p: { machineId: string; question: string; ticketId?: string }) {
  const { t } = useTranslation();
  const q = p.question.trim();
  const search = useQuery({
    queryKey: ['manual-search', p.machineId, q],
    queryFn: () => searchMachineManuals(p.machineId, q),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });
  const found = search.data?.found === true;
  const asked = useAsked(p.machineId, q, found, p.ticketId);
  if (search.isPending)
    return (
      <p className="v2-fix-note" aria-busy="true">
        {t('manual.loading')}
      </p>
    );
  if (search.isError) return <Notice tone="loss" title={t('manual.failed')} />;
  const state = blockState(search.data, asked.question?.reply ?? null);
  if (state.kind === 'no-manual') return <p className="v2-sub">{t('manual.noManual')}</p>;
  return (
    <section
      className="v2-card v2-pad v2-manual"
      aria-labelledby="manual-heading"
      aria-live="polite"
    >
      <h2 id="manual-heading" className="v2-h2">
        {t('manual.heading')}
      </h2>
      <Body state={state} />
      {state.kind === 'answer' && asked.question ? <Helped id={asked.question.id} /> : null}
      <p className="v2-sub">{t('manual.sentNote')}</p>
    </section>
  );
}

/** The written answer: asked once per question, then read again every 2 s while it is being written. */
function useAsked(machineId: string, q: string, found: boolean, ticketId?: string) {
  const [since] = useState(() => Date.now());
  const ask = useMutation({ mutationFn: () => askManual(machineId, q, ticketId) });
  const { mutate, reset } = ask;
  useEffect(() => {
    reset();
    if (found) mutate();
  }, [machineId, q, found, mutate, reset]);
  const id = ask.data?.id;
  const poll = useQuery({
    queryKey: ['manual-question', id],
    queryFn: () => manualQuestion(id!),
    enabled: id !== undefined,
    refetchInterval: (query) =>
      query.state.data?.reply.state === 'pending' && Date.now() - since < ANSWER_WAIT_MS
        ? 2000
        : false,
  });
  const question: ManualQuestion | undefined = poll.data ?? ask.data;
  return { question };
}

function Body({ state }: { state: BlockState }): ReactNode {
  const { t } = useTranslation();
  switch (state.kind) {
    case 'not-found':
      return (
        <>
          <Notice tone="neutral" title={t('manual.notFound')} />
          {state.near.length > 0 ? (
            <p className="v2-sub">
              {t('manual.nearPages')}{' '}
              {state.near.map((h) => (
                <PageLink key={h.id} documentId={h.documentId} page={h.page} />
              ))}
            </p>
          ) : null}
        </>
      );
    case 'writing':
      return (
        <>
          <p className="v2-sub" aria-busy="true">
            {t('manual.writing')}
          </p>
          <Passages hits={state.hits} />
        </>
      );
    case 'answer':
      return (
        <>
          <Answer safety={state.safety} steps={state.steps} sample={state.sample} />
          <MoreToggle label={t('manual.ownWords')}>
            <Passages hits={state.hits} />
          </MoreToggle>
        </>
      );
    case 'passages':
      return <Passages hits={state.hits} />;
    default:
      return null;
  }
}

function Answer(p: { safety: ManualPoint[]; steps: ManualPoint[]; sample: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="v2-manual-answer">
      {p.safety.length > 0 ? (
        <Notice tone="risk" title={t('manual.safety')}>
          {p.safety.map((s) => s.text).join(' ')}
        </Notice>
      ) : null}
      <h3 className="v2-h3">{t('manual.answer')}</h3>
      <ol className="v2-manual-steps">
        {p.steps.map((s, i) => (
          <li key={`${s.documentId}-${s.page}-${i}`}>
            {s.text} <PageLink documentId={s.documentId} page={s.page} />
          </li>
        ))}
      </ol>
      {p.sample ? <p className="v2-sub">{t('manual.sample')}</p> : null}
    </div>
  );
}

function Passages({ hits }: { hits: ManualHit[] }) {
  const { t } = useTranslation();
  return (
    <ol className="v2-manual-hits">
      {withoutRepeats(hits)
        .slice(0, 5)
        .map((h) => (
          <li key={h.id} className="v2-manual-hit">
            {h.code && h.kind === 'alarm' ? (
              <strong>{t('manual.alarm', { code: h.code })}</strong>
            ) : null}
            <p className="v2-manual-text">{readable(h.text, h.kind === 'alarm')}</p>
            <Link className="v2-manual-where" to={pageHref(h.documentId, h.page)}>
              {t('manual.where', { title: h.title, page: h.page })}
            </Link>
          </li>
        ))}
    </ol>
  );
}

export function PageLink({ documentId, page }: { documentId: string; page: number }) {
  const { t } = useTranslation();
  return (
    <Link className="v2-manual-page" to={pageHref(documentId, page)}>
      {t('manual.page', { page })}
    </Link>
  );
}

function Helped({ id }: { id: string }) {
  const { t } = useTranslation();
  const mark = useMutation({ mutationFn: (helped: boolean) => markHelped(id, helped) });
  if (mark.isSuccess) return <p className="v2-sub">{t('manual.thanks')}</p>;
  return (
    <div className="v2-row v2-gap-6">
      <Button small tier="secondary" onClick={() => mark.mutate(true)}>
        {t('manual.helped')}
      </Button>
      <Button small onClick={() => mark.mutate(false)}>
        {t('manual.notHelped')}
      </Button>
    </div>
  );
}
