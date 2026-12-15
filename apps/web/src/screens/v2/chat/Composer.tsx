import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Message } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import * as api from './api.js';
import { AttachButton } from './Files.js';
import { useTypingSignal } from './presence.js';
import { clientKey, mentionsIn } from './model.js';

/** The box to write in under a chat: text with @names, a photo or file, and editing your own last words. */
export function Composer({
  id,
  me,
  people,
  editing,
  onDone,
}: {
  id: string;
  me: string | null;
  people: { personId: string; name: string }[];
  editing: Message | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [text, setText] = useState('');
  useEffect(() => {
    setText(editing?.body ?? '');
  }, [editing]);
  const save = useMutation({
    mutationFn: (body: string) =>
      editing
        ? api.edit(id, editing.id, body)
        : api.send(id, { body, clientKey: clientKey(), mentions: mentionsIn(body, people, me) }),
    onSuccess: () => {
      setText('');
      onDone();
      void client.invalidateQueries({ queryKey: ['chat'] });
    },
  });
  const body = text.trim();
  const go = () => body && save.mutate(body);
  return (
    <form
      className="v2-chat-compose"
      onSubmit={(e) => {
        e.preventDefault();
        if (body) save.mutate(body);
      }}
    >
      {editing ? <p className="v2-sub">{t('chat.editing')}</p> : null}
      {save.isError ? (
        <p className="v2-sub" role="alert">
          {t('chat.failed')}
        </p>
      ) : null}
      <div className="v2-chat-compose-row">
        {editing ? null : <AttachButton id={id} />}
        <Field text={text} typingIn={editing ? null : id} onText={setText} onSend={go} />
        {editing ? <Button onClick={onDone}>{t('chat.cancel')}</Button> : null}
        <Button primary disabled={!body || save.isPending} onClick={() => save.mutate(body)}>
          {editing ? t('chat.save') : t('chat.send')}
        </Button>
      </div>
    </form>
  );
}

function Field({
  text,
  typingIn,
  onText,
  onSend,
}: {
  text: string;
  /** The chat told "typing" while keys are pressed; none while an old message is edited (ADR 0129). */
  typingIn: string | null;
  onText: (v: string) => void;
  onSend: () => void;
}) {
  const { t } = useTranslation();
  const signal = useTypingSignal(typingIn ?? '');
  return (
    <textarea
      className="v2-chat-field"
      rows={1}
      value={text}
      placeholder={t('chat.compose')}
      aria-label={t('chat.compose')}
      maxLength={4000}
      onChange={(e) => {
        onText(e.target.value);
        if (typingIn && e.target.value.trim()) signal();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onSend();
        }
      }}
    />
  );
}
