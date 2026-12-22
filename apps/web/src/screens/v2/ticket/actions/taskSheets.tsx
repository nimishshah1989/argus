/* eslint-disable i18next/no-literal-string -- field names and prop values only; every visible string goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { CommandBody, Config, Ticket, TicketEvent } from '../../../../api.js';
import { closeAt, STEP_MIN, stepFinish } from '../../../../components/closeFinish.js';
import { formatClock, formatMinutes, machineLabel } from '../../../../components/format.js';
import { taskDownMin, taskStart, type TaskStart } from '../../../../components/taskClock.js';
import { FinishTime } from '../../../../ui/v2/close-kit.js';
import { Drawer } from '../../../../ui/v2/drawer.js';
import { Form, FormSheet } from '../../../../ui/v2/form-sheet.js';

/** The server's cap on a close note; a longer one queued offline would be refused on replay. */
const NOTE_MAX = 2000;
const MINUTE = 60_000;

interface TaskSheetProps {
  ticket: Ticket;
  config: Config;
  personId: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
}

function actingAs(config: Config, personId: string, t: TFunction) {
  const name = config.people.find((person) => person.id === personId)?.name ?? '';
  return name ? t('closes.actingAs', { name }) : undefined;
}

/**
 * Start a follow-up task (Bhaven's note D10): one question, "is the machine stopped during this work?". Yes counts
 * the time from Start to Done as follow-up downtime on the breakdown; No records the time and adds no downtime.
 */
export function StartTaskSheet(
  p: TaskSheetProps & { onRun: (action: 'start', body: CommandBody) => Promise<boolean> },
) {
  const { t } = useTranslation();
  return (
    <FormSheet
      open
      onOpenChange={(open) => {
        if (!open) p.onClose();
      }}
      title={t('tasks.start.title', { what: machineLabel(p.ticket, p.config.machines) })}
      description={p.ticket.problem}
      submitLabel={t('tasks.start.submit')}
      backLabel={t('closes.back')}
      actingAs={actingAs(p.config, p.personId, t)}
      fields={[
        {
          name: 'machineStopped',
          label: t('tasks.start.question'),
          kind: 'choice',
          required: true,
          choices: [
            { value: 'yes', label: t('tasks.start.yes') },
            { value: 'no', label: t('tasks.start.no') },
          ],
        },
      ]}
      note={(values) =>
        values.machineStopped
          ? t(values.machineStopped === 'yes' ? 'tasks.start.yesHint' : 'tasks.start.noHint')
          : null
      }
      offlineAllowed
      pending={p.pending}
      error={p.error}
      onSubmit={(values) => p.onRun('start', { machineStopped: values.machineStopped === 'yes' })}
    />
  );
}

/** "Follow-up downtime 25 min: machine stopped since 20:30", or that the machine ran and nothing is added. */
function downtimeLine(
  start: TaskStart | null,
  finish: Date,
  zone: string | undefined,
  t: TFunction,
): string | null {
  const minutes = taskDownMin(start, finish);
  if (minutes === null || start === null) return null;
  if (!start.machineStopped) return t('tasks.done.noDowntime');
  return t('tasks.done.downtime', {
    minutes: formatMinutes(minutes),
    time: formatClock(start.at.toISOString(), zone),
  });
}

/** The latest time on the task's log: a finish can't be set before it. */
function lastEventAt(ticket: Ticket, events: TicketEvent[], now: Date): Date {
  const times = [ticket.reportedAt, ...events.map((event) => event.at)].map((iso) =>
    Date.parse(iso),
  );
  return new Date(Math.min(Math.max(...times), now.getTime()));
}

/** The finish time, moved in the close screen's 5-minute steps, never typed (Bhaven's note D10). */
function TaskFinish(p: {
  finish: Date;
  now: Date;
  floor: Date;
  zone: string | undefined;
  onChange: (finish: Date) => void;
}) {
  const { t } = useTranslation();
  const behind = Math.round((p.now.getTime() - p.finish.getTime()) / MINUTE);
  return (
    <FinishTime
      title={t('closes.finish.title')}
      label={t('closes.finish.label')}
      time={formatClock(p.finish.toISOString(), p.zone)}
      status={
        behind <= 0
          ? t('closes.finish.now')
          : t('closes.finish.ago', { time: formatMinutes(behind) })
      }
      hint={t('tasks.done.finishHint')}
      earlier={t('closes.finish.earlier')}
      now={t('closes.finish.now')}
      later={t('closes.finish.later')}
      canEarlier={p.finish > p.floor}
      canNow={p.finish < p.now}
      isNow={p.finish >= p.now}
      canLater={p.finish < p.now}
      onEarlier={() => p.onChange(stepFinish(p.finish, -STEP_MIN, p.floor, p.now))}
      onNow={() => p.onChange(p.now)}
      onLater={() => p.onChange(stepFinish(p.finish, STEP_MIN, p.floor, p.now))}
    />
  );
}

/**
 * Mark a follow-up task done when its start said whether the machine is stopped: when it finished (5-minute steps)
 * and what was done. The machine-stopped minutes come from the clock; nobody types them.
 */
export function TaskDoneSheet(
  p: TaskSheetProps & {
    events: TicketEvent[];
    onRun: (action: 'close', body: CommandBody) => Promise<boolean>;
  },
) {
  const { t } = useTranslation();
  const [now] = useState(() => new Date());
  const [finish, setFinish] = useState(now);
  const zone = p.config.timeZone;
  const start = taskStart(p.events);
  const title = t('closes.done.title', { what: machineLabel(p.ticket, p.config.machines) });
  const close = () => p.onClose();
  const content = (
    <div className="v2-stack">
      <TaskFinish
        finish={finish}
        now={now}
        floor={lastEventAt(p.ticket, p.events, now)}
        zone={zone}
        onChange={setFinish}
      />
      <Form
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={title}
        description={p.ticket.problem}
        submitLabel={t('closes.done.submit')}
        backLabel={t('closes.back')}
        actingAs={actingAs(p.config, p.personId, t)}
        fields={[
          {
            name: 'note',
            label: t('closes.done.what'),
            required: true,
            multiline: true,
            maxLength: NOTE_MAX,
          },
        ]}
        note={() => downtimeLine(start, finish, zone, t)}
        offlineAllowed
        pending={p.pending}
        error={p.error}
        onSubmit={(values) =>
          p.onRun('close', {
            kind: 'done',
            at: closeAt(finish, now, new Date()).toISOString(),
            note: (values.note ?? '').trim(),
          })
        }
      />
    </div>
  );
  return <Drawer drawer={{ label: title, onClose: close, content }} />;
}

/** The task's start asked the question, so Done needs no minutes box. */
export function startAnswered(events: TicketEvent[]): boolean {
  return taskStart(events)?.machineStopped !== undefined;
}
