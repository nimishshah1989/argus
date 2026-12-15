import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import * as api from './api.js';
import { useChatStream } from './live.js';
import { Talk } from './View.js';

type Kind = 'ticket' | 'machine';

/**
 * The chat of one ticket or machine (ADR 0156), on its page. It starts closed: looking at a page writes nothing and
 * puts no chat in the reader's list. "Open the chat" makes the reader a member, so new messages reach them later.
 * Nothing shows for a login that may not chat (the TV board, a shared phone with nobody acting): the server refuses
 * it, and the card goes away.
 */
export function WorkChat({ kind, workId }: { kind: Kind; workId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const title = t(kind === 'ticket' ? 'chat.work.ticket' : 'chat.work.machine');
  if (opened) return <Opened kind={kind} workId={workId} title={title} />;
  return (
    <Panel
      title={title}
      aside={<Button onClick={() => setOpened(true)}>{t('chat.work.open')}</Button>}
    >
      <p className="v2-sub">{t('chat.work.hint')}</p>
    </Panel>
  );
}

function Opened({ kind, workId, title }: { kind: Kind; workId: string; title: string }) {
  const { live, typing } = useChatStream();
  const thread = useQuery({
    queryKey: api.workKey(kind, workId),
    queryFn: () => api.openWork(kind, workId),
    retry: false,
    staleTime: Infinity,
  });
  if (!thread.data) return null;
  return (
    <div className="v2-chat-work">
      <Talk openId={thread.data.id} live={live} typing={typing} title={title} />
    </div>
  );
}
