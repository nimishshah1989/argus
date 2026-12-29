/* eslint-disable i18next/no-literal-string -- ids, tones and icon names only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { FaultLearning, RuleDecisionBody } from '@uptimo/shared';
import { decideRule, faultLearningQuery, useFaultLearning } from '../../../api-fault-codes.js';
import { getConfig } from '../../../api.js';
import { formatDateTime } from '../../../components/format.js';
import { useOnline } from '../../../data/index.js';
import { viewState } from '../../../patterns/view-state.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import {
  codeName,
  draftTitle,
  latestAccuracy,
  monthName,
  percent,
  type Translate,
} from './model.js';

type Draft = FaultLearning['drafts'][number];
type Decision = FaultLearning['decisions'][number];
type Accuracy = FaultLearning['accuracy'][number];

/** One draft: what it says, the corrections behind it, its test on checked breakdowns, and Approve or Reject. */
function DraftCard({ draft, canDecide }: { draft: Draft; canDecide: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (decision: RuleDecisionBody['decision']) =>
      decideRule({ kind: draft.kind, word: draft.word, code: draft.code, decision }),
    onSettled: () => client.invalidateQueries({ queryKey: faultLearningQuery.queryKey }),
  });
  return (
    <li className="v2-card v2-pad v2-stack v2-gap-6" data-testid="rule-draft">
      <strong>{draftTitle(t as unknown as Translate, draft)}</strong>
      <p>
        {t('faultCodes.learn.evidence', {
          corrections: draft.corrections,
          people: draft.people,
          share: percent(draft.share),
        })}
      </p>
      <div className="v2-row v2-gap-6">
        <KeyPill
          tone={draft.replay.breaks === 0 ? 'gain' : 'risk'}
          icon={draft.replay.breaks === 0 ? 'check' : 'alert'}
          text={t('faultCodes.learn.replay', draft.replay)}
        />
      </div>
      {decide.isError ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('common.error')}
        </p>
      ) : null}
      {canDecide ? (
        <div className="v2-row v2-gap-6">
          <button
            type="button"
            className="v2-btn v2-btn-primary"
            disabled={decide.isPending}
            onClick={() => decide.mutate('approved')}
          >
            {t('faultCodes.learn.approve')}
          </button>
          <button
            type="button"
            className="v2-btn v2-btn-ghost"
            disabled={decide.isPending}
            onClick={() => decide.mutate('rejected')}
          >
            {t('faultCodes.learn.reject')}
          </button>
        </div>
      ) : (
        <p className="v2-sub">{t('faultCodes.learn.onlyNamed')}</p>
      )}
    </li>
  );
}

/** One decision: approved or rejected, the word and code, who and when. */
function DecisionRow({ row, name, timeZone }: { row: Decision; name: string; timeZone?: string }) {
  const { t } = useTranslation();
  const approved = row.decision === 'approved';
  return (
    <li className="v2-row v2-gap-6" data-testid="rule-decision">
      <KeyPill
        tone={approved ? 'gain' : 'neutral'}
        icon={approved ? 'check' : 'close'}
        text={t(approved ? 'faultCodes.learn.approved' : 'faultCodes.learn.rejected')}
      />
      <span>
        {t('faultCodes.learn.means', {
          word: row.word,
          code: codeName(t as unknown as Translate, row.kind, row.code),
        })}
      </span>
      <span className="v2-sub">
        {t('faultCodes.learn.decidedBy', { name, date: formatDateTime(row.decidedAt, timeZone) })}
      </span>
    </li>
  );
}

/** The accuracy table's columns: month, field, kept, changed, filled a blank, right first time. */
function accuracyColumns(t: Translate): Column<Accuracy>[] {
  return [
    { key: 'month', label: t('faultCodes.learn.col.month'), cell: (r) => monthName(r.month) },
    {
      key: 'field',
      label: t('faultCodes.learn.col.field'),
      cell: (r) => t(`faultCodes.label.${r.kind}`),
    },
    {
      key: 'agreed',
      label: t('faultCodes.learn.col.agreed'),
      numeric: true,
      cell: (r) => r.agreed,
    },
    {
      key: 'corrected',
      label: t('faultCodes.learn.col.corrected'),
      numeric: true,
      cell: (r) => r.corrected,
    },
    {
      key: 'missed',
      label: t('faultCodes.learn.col.missed'),
      numeric: true,
      cell: (r) => r.missed,
    },
    {
      key: 'right',
      label: t('faultCodes.learn.col.right'),
      numeric: true,
      cell: (r) => percent(r.rightFirstTime),
    },
  ];
}

/** Right first time per field and month, from people's checks (ADR 0331 point 5). */
function AccuracyTable({ rows }: { rows: Accuracy[] }) {
  const { t } = useTranslation();
  const latest = latestAccuracy(rows);
  return (
    <DataTable
      rows={[...rows].reverse()}
      rowKey={(r) => `${r.month}-${r.kind}`}
      columns={accuracyColumns(t as unknown as Translate)}
      filters={[]}
      text={(r) => `${r.month} ${r.kind}`}
      takeaway={
        latest
          ? {
              tone: 'neutral',
              tag: monthName(latest.month),
              text: ['system', 'part', 'fault']
                .map(
                  (kind) =>
                    `${t(`faultCodes.label.${kind}`)} ${percent(latest.byKind[kind] ?? null)}`,
                )
                .join(' · '),
            }
          : undefined
      }
      words={{
        title: t('faultCodes.learn.accuracy'),
        search: '',
        showing: t('v2p.showing'),
        noResults: t('faultCodes.learn.accuracyNone'),
      }}
    />
  );
}

/** The drafts waiting for a decision, or why there are none. */
function DraftsSection({ data }: { data: FaultLearning }) {
  const { t } = useTranslation();
  return (
    <section className="v2-card v2-pad v2-stack v2-gap-6" aria-labelledby="learn-drafts">
      <h3 id="learn-drafts" className="v2-h3">
        {t('faultCodes.learn.drafts')}
      </h3>
      {data.drafts.length === 0 ? (
        <p className="v2-sub">
          {t(
            data.decisions.length > 0
              ? 'faultCodes.learn.draftsDecided'
              : 'faultCodes.learn.draftsNone',
          )}
        </p>
      ) : (
        <ul className="v2-stack v2-gap-6">
          {data.drafts.map((draft) => (
            <DraftCard
              key={`${draft.kind}-${draft.word}-${draft.code}`}
              draft={draft}
              canDecide={data.canDecide}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** What was decided, newest first, with who and when. */
function DecisionsSection({
  data,
  names,
  timeZone,
}: {
  data: FaultLearning;
  names: Map<string, string>;
  timeZone?: string;
}) {
  const { t } = useTranslation();
  return (
    <section className="v2-card v2-pad v2-stack v2-gap-6" aria-labelledby="learn-decided">
      <h3 id="learn-decided" className="v2-h3">
        {t('faultCodes.learn.decisions')}
      </h3>
      {data.decisions.length === 0 ? (
        <p className="v2-sub">{t('faultCodes.learn.decisionsNone')}</p>
      ) : (
        <ul className="v2-stack v2-gap-6">
          {data.decisions.map((row) => (
            <DecisionRow
              key={`${row.kind}-${row.word}-${row.code}`}
              row={row}
              name={names.get(row.decidedBy) ?? '—'}
              timeZone={timeZone}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Part and fault learning (ADR 0331): the words the checks support, each with its test on checked breakdowns, for a
 * named person to approve or reject; what was decided and by whom; and how often the app was right first time.
 */
export function FaultLearningView() {
  const { t } = useTranslation();
  const learning = useFaultLearning();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const online = useOnline();
  const [names] = useState(() => new Map<string, string>());
  for (const person of config.data?.people ?? []) names.set(person.id, person.name);
  const state = viewState({
    online,
    hasData: learning.data !== undefined,
    isEmpty: false,
    error: learning.error,
  });
  return (
    <>
      <h2 className="v2-h2">{t('faultCodes.learn.title')}</h2>
      <p className="v2-crud-hint">
        {t('faultCodes.learn.sub')}
        {learning.data ? (
          // The count closes the intro, so it no longer floats as a line of its own.
          <span data-testid="checks-count">
            {' '}
            {t('faultCodes.learn.checks', { count: learning.data.checks })}
          </span>
        ) : null}
      </p>
      <ScreenStates loaded={{ state, model: learning.data, retry: () => void learning.refetch() }}>
        {(data) => (
          <div className="v2-stack v2-gap-12">
            <DraftsSection data={data} />
            <DecisionsSection data={data} names={names} timeZone={config.data?.timeZone} />
            {data.accuracy.length === 0 ? (
              <section className="v2-card v2-pad v2-stack v2-gap-6">
                <h3 className="v2-h3">{t('faultCodes.learn.accuracy')}</h3>
                <p className="v2-sub">{t('faultCodes.learn.accuracyNone')}</p>
              </section>
            ) : (
              <AccuracyTable rows={data.accuracy} />
            )}
          </div>
        )}
      </ScreenStates>
    </>
  );
}
