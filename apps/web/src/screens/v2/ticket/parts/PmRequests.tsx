import { useEffect, useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmRequest, PmRequestItem } from '@uptimo/shared';
import { errorMessage, formatDateTime } from '../../../../components/format.js';
import { Button } from '../../../../ui/v2/button.js';
import { FieldLabel, TextArea } from '../../../../ui/v2/floor-kit.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { Panel } from '../../../../ui/v2/panel.js';
import {
  answerPmRequest,
  askOnPm,
  getPmRequests,
  REQUESTS_KEY,
  requestsKey,
  type RequestsOf,
} from './pm-requests-api.js';
import './pm-requests.css';

const MAX = 500;

/** How many of a PM's requests maintenance has not answered. */
export const waitingIn = (item: Pick<PmRequestItem, 'requests'> | null | undefined): number =>
  item?.requests.filter((request) => request.answer === null).length ?? 0;

/** One box of words and its button. A refused or failed send keeps the words and says why. */
export function WordsForm(props: {
  /** The words may be left empty (remarks beside a signature). */
  optional?: boolean;
  words: { label: string; placeholder: string; send: string };
  start?: string;
  send: (text: string) => Promise<unknown>;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const client = useQueryClient();
  const [text, setText] = useState(props.start ?? '');
  const save = useMutation({
    mutationFn: () => props.send(text.trim()),
    onSuccess: async () => {
      setText('');
      props.onDone?.();
      await client.invalidateQueries({ queryKey: REQUESTS_KEY });
    },
  });
  return (
    <div className="v2-pmr-form">
      <FieldLabel htmlFor={id}>{props.words.label}</FieldLabel>
      <TextArea
        id={id}
        rows={2}
        maxLength={MAX}
        value={text}
        placeholder={props.words.placeholder}
        onChange={(event) => setText(event.target.value)}
      />
      {save.error ? <Notice tone="loss" title={errorMessage(save.error)} /> : null}
      <div className="v2-pmr-buttons">
        <Button
          primary
          disabled={save.isPending || (!props.optional && text.trim() === '')}
          onClick={() => save.mutate()}
        >
          {save.isPending ? t('common.saving') : props.words.send}
        </Button>
        {props.onDone ? <Button onClick={props.onDone}>{t('pmreq.cancel')}</Button> : null}
      </div>
    </div>
  );
}

/** "Write a request": the box opens under the button, so a list of PMs stays short. */
export function AskForm({ item }: { item: PmRequestItem }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!item.canAsk) return null;
  if (!open)
    return (
      <div className="v2-pmr-buttons">
        <Button tier="secondary" onClick={() => setOpen(true)}>
          {t('pmreq.ask')}
        </Button>
      </div>
    );
  return (
    <WordsForm
      words={{
        label: t('pmreq.ask.label'),
        placeholder: t('pmreq.ask.placeholder'),
        send: t('pmreq.ask.send'),
      }}
      send={(text) => askOnPm(item.id, text)}
      onDone={() => setOpen(false)}
    />
  );
}

/** Maintenance's side of one request: the answer box, open at once on the checklist, else behind a button. */
function AnswerForm(props: { itemId: string; request: PmRequest; open: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { request } = props;
  if (!request.canAnswer) return null;
  const always = props.open && request.answer === null;
  if (!always && !open)
    return (
      <div className="v2-pmr-buttons">
        <Button tier={request.answer ? 'tertiary' : 'secondary'} onClick={() => setOpen(true)}>
          {t(request.answer ? 'pmreq.answer.change' : 'pmreq.answer')}
        </Button>
      </div>
    );
  return (
    <WordsForm
      words={{
        label: t('pmreq.answer.label'),
        placeholder: t('pmreq.answer.placeholder'),
        send: t('pmreq.answer.send'),
      }}
      start={request.answer?.text}
      send={(text) => answerPmRequest(props.itemId, request.id, text)}
      onDone={always ? undefined : () => setOpen(false)}
    />
  );
}

/** Each request with who wrote it, and its answer, or that it has none. */
export function RequestList(props: {
  item: PmRequestItem;
  timeZone?: string;
  /** The answer boxes stand open (the checklist, where they are filled). */
  open?: boolean;
}) {
  const { t } = useTranslation();
  const { item, timeZone } = props;
  const when = (iso: string) => formatDateTime(iso, timeZone);
  const over = item.stage === 'done' || item.stage === 'missed' || item.stage === 'cancelled';
  if (item.requests.length === 0) return null;
  return (
    <ul className="v2-pmr-list">
      {item.requests.map((request) => (
        <li key={request.id}>
          <p className="v2-pmr-words">{request.text}</p>
          <p className="v2-sub">{t('pmreq.by', { name: request.by, when: when(request.at) })}</p>
          {request.answer ? (
            <div className="v2-pmr-answer">
              <p className="v2-pmr-words">{request.answer.text}</p>
              <p className="v2-sub">
                {t('pmreq.answerBy', {
                  name: request.answer.by,
                  when: when(request.answer.at),
                })}
              </p>
            </div>
          ) : (
            <p className="v2-pmr-waiting">{t(over ? 'pmreq.notAnswered' : 'pmreq.waiting')}</p>
          )}
          <AnswerForm
            key={request.answer?.at ?? 'none'}
            itemId={item.id}
            request={request}
            open={props.open ?? false}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * A PM's requests on the job's page, on its checklist and on its date's page: nothing at all while there are none and
 * this login cannot write one here. `asks` offers "Write a request" (the PM date page); `onWaiting` hears how many
 * are not answered, so Finish can say so.
 */
export function PmRequestsCard(props: {
  of: RequestsOf;
  timeZone?: string;
  open?: boolean;
  asks?: boolean;
  onWaiting?: (count: number) => void;
}) {
  const { t } = useTranslation();
  const read = useQuery({
    queryKey: requestsKey(props.of),
    queryFn: () => getPmRequests(props.of),
  });
  const item = read.data?.item ?? null;
  const waiting = waitingIn(item);
  const { onWaiting } = props;
  useEffect(() => onWaiting?.(waiting), [onWaiting, waiting]);
  if (!item || (item.requests.length === 0 && !(props.asks && item.canAsk))) return null;
  return (
    <Panel title={t('pmreq.title')}>
      <div className="v2-pmr-form">
        <RequestList item={item} timeZone={props.timeZone} open={props.open} />
        {props.asks ? <AskForm item={item} /> : null}
      </div>
    </Panel>
  );
}
