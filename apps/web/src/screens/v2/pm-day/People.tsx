/* eslint-disable i18next/no-literal-string -- class names and entity kinds only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PmDayPersonReply, PmDayReply } from '@uptimo/shared/pm-day';
import { Button } from '../../../ui/v2/button.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { LIST_KEY, putPmPeople } from '../pm-dates/api.js';
import type { PmDate } from '../pm-dates/model.js';
import { barOf, freeText, hoursText, isOpen, type T } from './model.js';

/** One person's working day as a bar: a block for each PM, hatched where its time is not set, the rest free. */
function Bar({ person, reply, t }: { person: PmDayPersonReply; reply: PmDayReply; t: T }) {
  const parts = barOf(person, reply.items);
  const text = parts.map((part) =>
    t('pmday.bar.pm', {
      machine: part.machineCode,
      time: part.minutes === null ? t('pmday.noTime') : hoursText(part.minutes),
    }),
  );
  return (
    <div className="v2-pday-bar" role="img" aria-label={text.join('; ') || freeText(person, t)}>
      {parts.map((part, i) => (
        <span
          key={part.key}
          className={part.minutes === null ? 'v2-pday-part v2-pday-untimed' : 'v2-pday-part'}
          style={{ width: `${part.width.toFixed(2)}%` }}
          title={text[i]}
        />
      ))}
    </div>
  );
}

/** "Put on a PM": the day's agreed PMs, one button each. The first person on a PM leads it, the rest support. */
function PutOn({ person, dates, t }: { person: PmDayPersonReply; dates: PmDate[]; t: T }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const put = useMutation({
    mutationFn: (item: PmDate) =>
      putPmPeople(item.id, [
        ...item.assignments.map(({ personId, role }) => ({ personId, role })),
        { personId: person.personId, role: item.assignments.length === 0 ? 'primary' : 'support' },
      ]),
    onSuccess: () => client.invalidateQueries({ queryKey: LIST_KEY }),
  });
  if (!open)
    return (
      <Button small onClick={() => setOpen(true)}>
        {t('pmday.put')}
      </Button>
    );
  return (
    <div className="v2-pday-put" role="group" aria-label={`${t('pmday.put')}, ${person.name}`}>
      {dates.map((item) => (
        <Button key={item.id} small disabled={put.isPending} onClick={() => put.mutate(item)}>
          {t('pmday.put.on', { machine: item.machineCode })}
        </Button>
      ))}
      <Button tier="tertiary" small onClick={() => setOpen(false)}>
        {t('pmday.put.close')}
      </Button>
      <ErrorNotice error={put.error instanceof Error ? put.error.message : ''} />
    </div>
  );
}

function Person({
  person,
  reply,
  dates,
  t,
}: {
  person: PmDayPersonReply;
  reply: PmDayReply;
  dates: PmDate[];
  t: T;
}) {
  const mine = person.pms.flatMap((key) => reply.items.find((item) => item.key === key) ?? []);
  // The server puts a person on one PM a day until the PMs have their standard times.
  const free = person.onShift && person.pms.length === 0 && dates.length > 0;
  const wrong = person.overMinutes > 0 || (!person.onShift && person.pms.length > 0);
  return (
    <li className="v2-pday-person">
      <div className="v2-pday-line">
        <span className="v2-pday-who">
          <EntityChip kind="person" id={person.personId} label={person.name} />
          {mine.map((item) => (
            <EntityChip
              key={item.key}
              kind="machine"
              id={item.machineId}
              label={item.machineCode}
            />
          ))}
        </span>
        {isOpen(reply) || wrong ? (
          <span className={wrong ? 'v2-sub v2-pday-over' : 'v2-sub'}>{freeText(person, t)}</span>
        ) : null}
      </div>
      {person.onShift ? <Bar person={person} reply={reply} t={t} /> : null}
      {free ? <PutOn person={person} dates={dates} t={t} /> : null}
    </li>
  );
}

/** Every maintenance person's day, people on a PM first; `dates` are the PMs this login may put people on. */
export function PeopleHours({ reply, dates, t }: { reply: PmDayReply; dates: PmDate[]; t: T }) {
  // A day that is over, or a Sunday, has no free time to give: only who was on a PM still shows.
  const open = isOpen(reply);
  const people = open ? reply.people : reply.people.filter((person) => person.pms.length > 0);
  const none = t(open ? 'pmday.people.none' : 'pmday.people.closed');
  return (
    <Panel title={t('pmday.people.title')} sub={t('pmday.people.sub')}>
      {people.length === 0 ? <p className="v2-sub">{none}</p> : null}
      <ul className="v2-pday-people">
        {people.map((person) => (
          <Person key={person.personId} person={person} reply={reply} dates={dates} t={t} />
        ))}
      </ul>
    </Panel>
  );
}
