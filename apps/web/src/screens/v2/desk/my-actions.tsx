import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MyAction, MyActionBody, MyActionsReply } from '@uptimo/shared';
import { http } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';

/**
 * The owner's side of an Action Center assignment (ADR 0111): what a supervisor gave this person, and their answer.
 * Done resolves the item on the Action Center itself; not done keeps it theirs, with the note. Drawn only when the
 * person has something assigned, so a desk with nothing assigned looks as it did.
 */
const KEY = ['my', 'actions'] as const;
const PATH = '/api/v1/my/actions';

export const answerAction = (key: string, body: MyActionBody): Promise<MyActionsReply> =>
  http(`${PATH}/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

function ActionRow({ action }: { action: MyAction }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [note, setNote] = useState(action.note ?? '');
  const answer = useMutation({
    mutationFn: (done: boolean) =>
      answerAction(action.key, { done, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: (reply) => client.setQueryData(KEY, reply),
  });
  return (
    <li className="v2-stack">
      <strong>{action.title}</strong>
      <span className="v2-sub">
        {action.due ? t('myact.due', { date: action.due }) : t('myact.noDue')}
      </span>
      <label className="v2-select-field">
        {t('myact.note')}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </label>
      <div className="v2-crud-actions">
        <Button primary disabled={answer.isPending} onClick={() => answer.mutate(true)}>
          {t('myact.done')}
        </Button>
        <Button disabled={answer.isPending} onClick={() => answer.mutate(false)}>
          {t('myact.notDone')}
        </Button>
      </div>
      {answer.isError ? <Notice tone="loss" title={t('myact.failed')} /> : null}
    </li>
  );
}

export function MyActions() {
  const { t } = useTranslation();
  const read = useQuery({ queryKey: KEY, queryFn: () => http<MyActionsReply>(PATH) });
  const actions = read.data?.actions ?? [];
  if (actions.length === 0) return null;
  return (
    <Panel title={t('myact.title')} sub={t('myact.sub')}>
      <ul className="v2-desk-rows">
        {actions.map((a) => (
          <ActionRow key={a.key} action={a} />
        ))}
      </ul>
    </Panel>
  );
}
