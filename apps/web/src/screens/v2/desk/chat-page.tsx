/* eslint-disable i18next/no-literal-string -- prop values only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { mayOpenDesk } from '../../../roles.js';
import { ChatView } from '../chat/View.js';
import { CHAT_PATH } from '../nav.js';
import { DeskFrame } from './Frame.js';

/** `/desk/chat`: the chats inside the Desk's frame, Chat marked on its tabs. A login without the Desk goes to Chat. */
export function DeskChatPage(): ReactNode {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  if (role !== undefined && !mayOpenDesk(role)) return <Navigate to={CHAT_PATH} replace />;
  return (
    <DeskFrame title={t('chat.title')} current="chat">
      <ChatView />
    </DeskFrame>
  );
}
