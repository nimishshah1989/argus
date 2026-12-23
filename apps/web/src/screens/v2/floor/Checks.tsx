/* eslint-disable i18next/no-literal-string -- tones, icons and keys only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmCheckItem, PmChecksReply } from '@uptimo/shared';
import { errorMessage, formatDateTime } from '../../../components/format.js';
import { useOnline } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Actions, FloorPanel, Line, MachineCard } from '../../../ui/v2/floor-kit.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { TYPES_KEY } from '../pm-types/api.js';
import { minutesText } from '../pm-types/model.js';
import { CHECKS_KEY, getChecks, tickCheck } from './checks-api.js';
import { allOk, checkKey, splitChecks, tickOf, unanswered, type Answers } from './checks-model.js';
import { CellPick } from './CellPick.js';
import { inCell } from './upcoming-model.js';
import './checks.css';

/** How many checks show before "Show more". */
const PAGE = 10;

/** The points with OK and Not OK. Nothing is chosen at first: whoever ticks has looked at each one, or says all are OK. */
function Points(p: { item: PmCheckItem; answers: Answers; onChange: (next: Answers) => void }) {
  const { t } = useTranslation();
  return (
    <ul className="v2-floor-checks">
      {p.item.points.map((point) => {
        const answer = p.answers[point.id];
        return (
          <li key={point.id}>
            <span>{point.label}</span>
            <Segmented
              label={point.label}
              options={[
                { key: 'ok', label: t('pmtypes.tick.ok') },
                { key: 'notOk', label: t('pmtypes.tick.notOk') },
              ]}
              value={answer === undefined ? '' : answer ? 'ok' : 'notOk'}
              onChange={(key) => p.onChange({ ...p.answers, [point.id]: key === 'ok' })}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** The open check: its points, "All points OK", and Save once every point has its answer. A refused save keeps them. */
function CheckForm(p: { item: PmCheckItem; onSaved: () => void; onClose: () => void }) {
  const { item } = p;
  const { t } = useTranslation();
  const online = useOnline();
  const client = useQueryClient();
  const [answers, setAnswers] = useState<Answers>({});
  const save = useMutation({
    mutationFn: () => tickCheck(tickOf(item, answers)),
    onSuccess: async () => {
      p.onSaved();
      await client.invalidateQueries({ queryKey: CHECKS_KEY });
      await client.invalidateQueries({ queryKey: TYPES_KEY });
    },
  });
  const left = unanswered(item, answers);
  return (
    <div className="v2-floor-check-form">
      <Points item={item} answers={answers} onChange={setAnswers} />
      {save.error ? <Notice tone="loss" title={errorMessage(save.error)} /> : null}
      {left > 0 ? <Line quiet>{t('pmtypes.tick.left', { count: left })}</Line> : null}
      {online ? null : <Line quiet>{t('kit.form.needsConnection')}</Line>}
      <Actions>
        <Button
          primary
          disabled={left > 0 || save.isPending || !online}
          onClick={() => save.mutate()}
        >
          {t(save.isPending ? 'common.saving' : 'pmtypes.tick.save')}
        </Button>
        {left > 0 ? (
          <Button onClick={() => setAnswers(allOk(item))}>{t('pmtypes.tick.allOk')}</Button>
        ) : null}
        <Button onClick={p.onClose}>{t('action.cancel')}</Button>
      </Actions>
    </div>
  );
}

/** Who did it and when; a point that was not OK is named, with the way to report it. */
function DoneLines(p: { item: PmCheckItem; timeZone?: string }) {
  const { t } = useTranslation();
  const done = p.item.done!;
  const when = formatDateTime(done.at, p.timeZone);
  return (
    <>
      <Line quiet>{t('pmtypes.tick.by', { name: done.by, when })}</Line>
      {done.notOk.length > 0 ? (
        <>
          <Line bad>{t('pmtypes.tick.wrong', { points: done.notOk.join(', ') })}</Line>
          <Link
            className="v2-btn v2-btn-ghost"
            to={`/floor?m=${encodeURIComponent(p.item.machineCode)}`}
          >
            {t('pmtypes.tick.report')}
          </Link>
        </>
      ) : null}
    </>
  );
}

function CheckCard(p: {
  item: PmCheckItem;
  today: string;
  timeZone?: string;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { item } = p;
  const late = item.dueOn < p.today;
  const time = item.standardMinutes === null ? null : minutesText(item.standardMinutes, t);
  const pill = item.done
    ? item.done.notOk.length > 0
      ? ({ key: 'pmtypes.tick.doneWrong', tone: 'risk', icon: 'alert' } as const)
      : ({ key: 'pmtypes.tick.done', tone: 'gain', icon: 'check' } as const)
    : late
      ? ({ key: 'pmtypes.tick.late', tone: 'risk', icon: 'clock' } as const)
      : ({ key: 'pmtypes.tick.todo', tone: 'neutral', icon: undefined } as const);
  return (
    <MachineCard
      code={item.machineCode}
      detail={[item.name, item.cell ?? t('pmreq.noCell'), time].filter(Boolean).join(' · ')}
      status={<KeyPill text={t(pill.key)} tone={pill.tone} icon={pill.icon} />}
    >
      {item.done ? <DoneLines item={item} timeZone={p.timeZone} /> : null}
      {!item.done && open ? (
        <CheckForm item={item} onSaved={p.onSaved} onClose={() => setOpen(false)} />
      ) : null}
      {!item.done && !open ? (
        <Actions>
          <Button tier="secondary" onClick={() => setOpen(true)}>
            {t('pmtypes.tick.start')}
          </Button>
        </Actions>
      ) : null}
    </MachineCard>
  );
}

type ListProps = { reply: PmChecksReply; timeZone?: string };

function Cards(p: ListProps & { items: PmCheckItem[]; onSaved: (item: PmCheckItem) => void }) {
  return (
    <ul className="v2-floor-list">
      {p.items.map((item) => (
        <li key={checkKey(item)}>
          <CheckCard
            item={item}
            today={p.reply.today}
            timeZone={p.timeZone}
            onSaved={() => p.onSaved(item)}
          />
        </li>
      ))}
    </ul>
  );
}

/** The list: how many are done, the ones to do by machine, then those done today. */
export function ChecksView(props: ListProps) {
  const { t } = useTranslation();
  const { reply } = props;
  const [cell, setCell] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const items = inCell(reply.items, cell);
  const { todo, done } = splitChecks(items, kept);
  const onSaved = (item: PmCheckItem) => setKept((now) => new Set([...now, checkKey(item)]));
  const count = items.filter((item) => item.done !== null).length;
  return (
    <div className="flex flex-col gap-3">
      <Line quiet>{t('pmtypes.tick.count', { done: count, count: items.length })}</Line>
      {reply.cell === null ? (
        <CellPick items={reply.items} value={cell} onChange={setCell} />
      ) : null}
      <Cards {...props} items={todo.slice(0, shown)} onSaved={onSaved} />
      {todo.length > shown ? (
        <Actions>
          <Button onClick={() => setShown((n) => n + PAGE)}>
            {t('pmreq.more', { n: todo.length - shown })}
          </Button>
        </Actions>
      ) : null}
      {done.length > 0 ? (
        <>
          <h3 className="v2-h3">{t('pmtypes.tick.doneToday')}</h3>
          <Cards {...props} items={done} onSaved={onSaved} />
        </>
      ) : null}
    </div>
  );
}

/** "Checks today" on the Floor's PM tab (ADR 0278, Bhaven's PM30): nothing at all while this login has none. */
export function ChecksPanel({ timeZone }: { timeZone?: string }): ReactNode {
  const { t } = useTranslation();
  const read = useQuery({ queryKey: CHECKS_KEY, queryFn: getChecks });
  if (!read.data?.items.length) return null;
  return (
    <FloorPanel title={t('pmtypes.tick.title')} quietOnline sync={false}>
      <ChecksView reply={read.data} timeZone={timeZone} />
    </FloorPanel>
  );
}
