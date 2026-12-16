import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Message } from '@uptimo/shared';
import { useSpeechService } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { SpeakToFill } from '../../../ui/v2/speak-field.js';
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
  const go = () => void (body && save.mutate(body));
  return (
    <form
      className="v2-chat-compose"
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      {editing ? <p className="v2-sub">{t('chat.editing')}</p> : null}
      <Failed show={save.isError} />
      <div className="v2-chat-compose-row">
        {editing ? null : <AttachButton id={id} />}
        <Field text={text} typingIn={editing ? null : id} onText={setText} onSend={go} />
        {editing ? (
          <Button onClick={onDone}>{t('chat.cancel')}</Button>
        ) : (
          <Speak onText={setText} />
        )}
        <Button primary disabled={!body || save.isPending} onClick={go}>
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

/**
 * The mic under the box (ADR 0164): the same "Speak to fill" sheet as the floor report, in Gujarati, Hindi or
 * English. The person's own words go into the box, not the English, so the chat reads as it was said.
 */
function Speak({ onText }: { onText: (update: (v: string) => string) => void }) {
  const { t } = useTranslation();
  const speech = useSpeechService('problem');
  return (
    <SpeakToFill
      fieldName={t('chat.compose')}
      service={speech}
      hint={false}
      onUse={(spoken) => {
        const said = (spoken.original ?? spoken.text).trim();
        onText((v) => (v.trim() ? `${v.trimEnd()} ${said}` : said));
      }}
    />
  );
}

function Failed({ show }: { show: boolean }) {
  const { t } = useTranslation();
  return show ? (
    <p className="v2-sub" role="alert">
      {t('chat.failed')}
    </p>
  ) : null;
}
