import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmOccurrenceDetailReply } from '@uptimo/shared';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { BOARD_KEY, getBoard } from '../planner/api.js';
import { LIST_KEY, listPmPlans, PLANS_KEY, putPmPeople } from './api.js';
import type { PmDate } from './model.js';
import { useDayWords } from './Table.js';
import { pmBySection, pmReadingText, pmTickText } from '../pm-points.js';

/**
 * Who does the PM: the maintenance team from the planner's people. The first one ticked leads; the rest support. A
 * person already on another confirmed or locked PM that day is refused by the server, in its own words.
 */
export function PeoplePicker({ item, onDone }: { item: PmDate; onDone: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const board = useQuery({ queryKey: BOARD_KEY, queryFn: getBoard });
  const [chosen, setChosen] = useState<string[]>(() => [
    ...item.assignments.filter((a) => a.role === 'primary').map((a) => a.personId),
    ...item.assignments.filter((a) => a.role !== 'primary').map((a) => a.personId),
  ]);
  const save = useMutation({
    mutationFn: () =>
      putPmPeople(
        item.id,
        chosen.map((personId, i) => ({ personId, role: i === 0 ? 'primary' : 'support' })),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: LIST_KEY });
      onDone();
    },
  });
  const people = (board.data?.people ?? []).filter((p) => p.active && p.team === 'maintenance');
  const toggle = (id: string) =>
    setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  return (
    <Panel title={t('pmdates.people.title')} sub={t('pmdates.people.sub')}>
      {board.isError ? <ErrorNotice error={t('pmdates.people.unreadable')} /> : null}
      {board.data && people.length === 0 ? (
        <p className="v2-sub">{t('pmdates.people.none')}</p>
      ) : null}
      <ul className="v2-pmd-people">
        {people.map((p) => {
          const at = chosen.indexOf(p.id);
          return (
            <li key={p.id}>
              <label className="v2-pmd-person">
                <input type="checkbox" checked={at >= 0} onChange={() => toggle(p.id)} />
                {p.name}
                {at >= 0 ? (
                  <span className="v2-sub">
                    {t(`pmdates.role.${at === 0 ? 'primary' : 'support'}`)}
                  </span>
                ) : null}
              </label>
            </li>
          );
        })}
      </ul>
      <ErrorNotice error={save.error instanceof Error ? save.error.message : ''} />
      <div className="v2-crud-actions">
        <Button primary disabled={save.isPending} onClick={() => save.mutate()}>
          {t('pmdates.people.save', { n: chosen.length })}
        </Button>
      </div>
    </Panel>
  );
}

/**
 * The plan's checklist, as a preview of what the job's form asks. Once the date has its job the points fold under
 * "See the points": they are ticked on the job, which the page's main button opens (Nimish, 23 Dec).
 */
export function Checklist({ planId, folded = false }: { planId: string; folded?: boolean }) {
  const { t } = useTranslation();
  const plans = useQuery({ queryKey: PLANS_KEY, queryFn: listPmPlans, retry: false });
  const plan = plans.data?.items.find((p) => p.id === planId);
  if (!plan) return null;
  if (folded)
    return (
      <details className="v2-card v2-pad">
        <summary className="v2-h3">{t('pmdates.checklist.seePoints')}</summary>
        <ChecklistPanel plan={plan} />
      </details>
    );
  return <ChecklistPanel plan={plan} />;
}

function ChecklistPanel({ plan }: { plan: { checklist: PmChecklistItem[] } }) {
  const { t } = useTranslation();
  return (
    <Panel
      title={t('pmdates.checklist.title')}
      sub={t('pmdates.checklist.sub', {
        n: plan.checklist.filter((c) => c.kind === 'tick').length,
        r: plan.checklist.filter((c) => c.kind === 'reading').length,
      })}
    >
      {plan.checklist.length === 0 ? (
        <p className="v2-sub">{t('pmdates.checklist.none')}</p>
      ) : (
        pmBySection(plan.checklist).map((group) => (
          <div key={group.name ?? ''} className="flex flex-col gap-2">
            {group.name ? <h4 className="v2-sub">{group.name}</h4> : null}
            <ul className="v2-pmd-checklist">
              {group.items.map((c) => (
                <li key={c.id}>{c.kind === 'tick' ? pmTickText(c) : pmReadingText(c)}</li>
              ))}
            </ul>
          </div>
        ))
      )}
    </Panel>
  );
}

/** Every move of the date, newest first, from the audit trail: what changed, to which day, and why. */
export function History({
  detail,
  loading,
}: {
  detail: PmOccurrenceDetailReply | undefined;
  loading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const day = useDayWords();
  const when = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  });
  const lines = [...(detail?.history ?? [])].reverse();
  return (
    <Panel title={t('pmdates.history.title')}>
      {loading ? <p className="v2-sub">{t('common.loading')}</p> : null}
      {!loading && lines.length === 0 ? (
        <p className="v2-sub">{t('pmdates.history.none')}</p>
      ) : null}
      <ol className="v2-pmd-history">
        {lines.map((h, i) => (
          <li key={`${h.at}-${i}`}>
            <span className="v2-sub">{when.format(new Date(h.at))}</span>
            <span>
              {t(`pmdates.action.${h.action}`, { defaultValue: h.action })}
              {h.toDate && h.toDate !== h.fromDate ? ` · ${day(h.toDate)}` : ''}
              {h.loginId === null ? ` · ${t('pmdates.history.system')}` : ''}
            </span>
            {h.reason ? <span className="v2-sub">{h.reason}</span> : null}
          </li>
        ))}
      </ol>
    </Panel>
  );
}
