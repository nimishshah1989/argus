/* eslint-disable i18next/no-literal-string -- ids only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { TASK_CHANNEL } from '@uptimo/shared';
import { addDays } from '@uptimo/domain/plant-tasks';
import type { Config, Me, Ticket } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { Panel } from '../../../ui/v2/panel.js';
import { LinkButton } from '../../../ui/v2/button.js';
import { NEW_TASK_PATH } from './paths.js';
import { FloorPanel } from '../../../ui/v2/floor-kit.js';
import { plantToday } from '../desk/model.js';
import { listTasks, TASKS_KEY } from './api.js';
import { TaskWork } from './TaskWork.js';
import { useTodayTasks } from './today.js';
import './plant-tasks.css';

/** Maintenance works any task; anyone else only the one assigned to them (ADR 0450 point 9). */
export function mayWorkTask(me: Me | undefined | null, assigneeId: string | null): boolean {
  if (holds(me?.role, 'tickets.work')) return true;
  return Boolean(me?.actingPersonId) && me?.actingPersonId === assigneeId;
}

/**
 * The checklist card on a plant task's ticket page (ADR 0450): read from the task list around the day it was raised
 * (a task is raised on its day or up to a week after), so the page shows the same answers the Floor does.
 */
export function PlantTaskCard({
  ticket,
  config,
  me,
}: {
  ticket: Ticket;
  config?: Config;
  me?: Me;
}): ReactNode {
  const { t } = useTranslation();
  const raised = plantToday(config?.timeZone ?? 'UTC', new Date(ticket.reportedAt));
  const from = addDays(raised, -30);
  const to = addDays(raised, 60);
  const tasks = useQuery({
    // The ticket's status and update time in the key: a Start or Mark done from the action bar reads it again.
    queryKey: [...TASKS_KEY, from, to, ticket.id, ticket.status],
    queryFn: () => listTasks(from, to),
    enabled: ticket.raisedChannel === TASK_CHANNEL,
    retry: false,
  });
  if (ticket.raisedChannel !== TASK_CHANNEL) return null;
  const item = tasks.data?.items.find((i) => i.ticketId === ticket.id);
  if (!item) return null;
  return (
    <Panel
      title={item.checklist.length > 0 ? t('ptask.checklist.title') : t('ptask.kind')}
      sub={item.checklist.length > 0 ? t('ptask.checklist.sub') : undefined}
    >
      <TaskWork
        item={item}
        config={config}
        personId={me?.actingPersonId ?? null}
        canWork={mayWorkTask(me, item.assigneeId)}
        buttons={!holds(me?.role, 'tickets.work')}
        heading={
          item.assigneeName ? (
            <span className="v2-sub">{t('ptask.assignedTo', { name: item.assigneeName })}</span>
          ) : null
        }
      />
    </Panel>
  );
}

/**
 * "Today's tasks" at the top of the Floor's My complaints (placement agreed 1 Jan): the acting person's plant tasks
 * for today and any still open from before, each with its checklist, Start and Done. On a shared floor phone the
 * acting person is the one chosen with Change person, so Done records them, not the shared login. Nothing is drawn
 * when the person has no task.
 */
export function TodayTasks({ me, config }: { me: Me; config: Config | undefined }): ReactNode {
  const { t } = useTranslation();
  const person = me.actingPersonId || null;
  const items = useTodayTasks(Boolean(person)).filter(
    (i) => i.ticketId && i.assigneeId === person && i.status !== 'cancelled',
  );
  if (!person || items.length === 0) return null;
  return (
    <FloorPanel title={t('ptask.today.title')} quietOnline sync={false}>
      <ul className="v2-floor-list v2-ptask-today">
        {items.map((item) => (
          <li key={item.ticketId} className="v2-card v2-pad">
            <TaskWork
              item={item}
              config={config}
              personId={person}
              canWork
              photos
              heading={<span className="v2-h3">{item.title}</span>}
            />
          </li>
        ))}
      </ul>
    </FloorPanel>
  );
}

/** New task in the Desk head row, for whoever assigns work (ADR 0450); nothing for anyone else. */
export function NewTaskAction({ role }: { role: string | undefined }): ReactNode {
  const { t } = useTranslation();
  if (!holds(role, 'tickets.assign')) return null;
  return (
    <LinkButton href={NEW_TASK_PATH} tier="primary" small>
      {t('ptask.new')}
    </LinkButton>
  );
}
