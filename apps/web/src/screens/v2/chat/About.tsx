import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import * as api from './api.js';

const PERSON = 'person' as const;

/** A room's people: for its members to see, and for an admin of the plant or the room to change. */
export function About({ id, me }: { id: string; me: string | null }) {
  const head = useQuery({ queryKey: api.messagesKey(id), queryFn: () => api.getMessages(id) }).data
    ?.thread;
  if (!head || head.kind !== 'room') return null;
  return <Room id={id} me={me} canManage={head.canManage} announce={head.announce} />;
}

function Room({
  id,
  me,
  canManage,
  announce,
}: {
  id: string;
  me: string | null;
  canManage: boolean;
  announce: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const members = useQuery({ queryKey: api.membersKey(id), queryFn: () => api.getMembers(id) });
  const people = useQuery({ queryKey: api.PEOPLE_KEY, queryFn: api.getPeople, enabled: canManage });
  const refresh = () => void client.invalidateQueries({ queryKey: ['chat'] });
  const add = useMutation({
    mutationFn: (personId: string) => api.addMember(id, personId),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (personId: string) => api.removeMember(id, personId),
    onSuccess: refresh,
  });
  const switchAnnounce = useMutation({
    mutationFn: () => api.setAnnounce(id, !announce),
    onSuccess: refresh,
  });
  const list = members.data?.members ?? [];
  const inRoom = new Set(list.map((m) => m.personId));
  const others = (people.data?.people ?? []).filter((p) => !inRoom.has(p.id));
  return (
    <Panel title={t('chat.about')} sub={t('chat.people', { count: list.length })}>
      <Members list={list} canManage={canManage} me={me} onRemove={(pid) => remove.mutate(pid)} />
      {canManage && others.length > 0 ? (
        <SelectField
          label={t('chat.add')}
          all={t('chat.choosePerson')}
          value=""
          options={others.map((p) => ({ key: p.id, label: p.name }))}
          onChange={(personId) => personId && add.mutate(personId)}
        />
      ) : null}
      {canManage ? (
        <label>
          <input
            type="checkbox"
            checked={announce}
            disabled={switchAnnounce.isPending}
            onChange={() => switchAnnounce.mutate()}
          />{' '}
          {t('chat.announce')}
        </label>
      ) : announce ? (
        <p className="v2-sub">{t('chat.announce.readOnly')}</p>
      ) : null}
      <p className="v2-sub">{t('chat.rule')}</p>
    </Panel>
  );
}

function Members({
  list,
  canManage,
  me,
  onRemove,
}: {
  list: { personId: string; name: string; role: 'member' | 'admin' }[];
  canManage: boolean;
  me: string | null;
  onRemove: (personId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="v2-chat-members">
      {list.map((m) => (
        <li key={m.personId}>
          <EntityChip kind={PERSON} id={m.personId} label={m.name} />
          {m.role === 'admin' ? <KeyPill tone="plan" text={t('chat.admin')} /> : null}
          {canManage && m.personId !== me ? (
            <button type="button" className="v2-chat-act" onClick={() => onRemove(m.personId)}>
              {t('chat.remove')}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
