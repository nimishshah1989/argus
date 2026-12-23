import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { getConfig } from '../../../api.js';
import * as api from './api.js';

/** "New chat" with one person, and for an admin "New room": both open the chat they made. */
export function Start({
  canCreateRoom,
  onOpen,
}: {
  canCreateRoom: boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [making, setMaking] = useState(false);
  const peopleList = useQuery({ queryKey: api.PEOPLE_KEY, queryFn: api.getPeople });
  const people = peopleList.data?.people ?? [];
  const client = useQueryClient();
  const opened = (thread: { id: string }) => {
    void client.invalidateQueries({ queryKey: api.THREADS_KEY });
    setMaking(false);
    onOpen(thread.id);
  };
  const direct = useMutation({ mutationFn: api.openDirect, onSuccess: opened });
  // ADR 0163: start talking about a machine from Chat itself (the floor has no machine page).
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const machines = config.data?.machines ?? [];
  const machine = useMutation({
    mutationFn: (id: string) => api.openWork('machine', id),
    onSuccess: opened,
  });
  return (
    <div className="v2-chat-start">
      {/* A picker is drawn once its list is in: an empty one is a menu that turns into the search box under the finger. */}
      {peopleList.isPending ? null : (
        <SelectField
          label={t('chat.new')}
          all={t('chat.choosePerson')}
          value=""
          options={people.map((p) => ({ key: p.id, label: p.name }))}
          onChange={(id) => id && direct.mutate(id)}
        />
      )}
      {config.isPending ? null : (
        <SelectField
          label={t('chat.newMachine')}
          all={t('chat.chooseMachine')}
          value=""
          options={machines.map((m) => ({ key: m.id, label: m.code }))}
          onChange={(id) => id && machine.mutate(id)}
        />
      )}
      {canCreateRoom ? (
        <Button onClick={() => setMaking(!making)}>{t('chat.newRoom')}</Button>
      ) : null}
      {making ? <NewRoom people={people} onMade={opened} /> : null}
    </div>
  );
}

function NewRoom({
  people,
  onMade,
}: {
  people: { id: string; name: string }[];
  onMade: (thread: { id: string }) => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [announce, setAnnounce] = useState(false);
  const make = useMutation({ mutationFn: api.createRoom, onSuccess: onMade });
  const toggle = (id: string) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div className="v2-chat-newroom">
      <label className="v2-crud-field">
        {t('chat.roomName')}
        <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <fieldset className="v2-chat-pick">
        <legend>{t('chat.roomPeople')}</legend>
        {people.map((p) => (
          <label key={p.id}>
            <input type="checkbox" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} />{' '}
            {p.name}
          </label>
        ))}
      </fieldset>
      <label>
        <input type="checkbox" checked={announce} onChange={() => setAnnounce(!announce)} />{' '}
        {t('chat.announce')}
        <span className="v2-sub"> · {t('chat.announce.hint')}</span>
      </label>
      <Button
        primary
        disabled={title.trim() === '' || make.isPending}
        onClick={() => make.mutate({ title: title.trim(), memberIds: [...chosen], announce })}
      >
        {t('chat.create')}
      </Button>
    </div>
  );
}
