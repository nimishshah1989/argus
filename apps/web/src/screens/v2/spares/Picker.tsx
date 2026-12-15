import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SPARE_OVERRIDE_REASONS,
  type Spare,
  type SpareLine,
  type SpareOverrideReason,
} from '@uptimo/shared';
import { canIssueSpares, type Role } from '@uptimo/domain';
import { ApiError, describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import * as api from './api.js';
import { qty, reportText } from './model.js';
import { useWords } from './words.js';
import './spares.css';

/** A line asked for: the phone makes its id, so a resend on a bad network is written once (ADR 0090). */
type Ask = { id: string; spareId?: string; typedName?: string; qty: number; label: string };

/** One line of the job: the spare, how many, a typed name still to match, and Remove until it went to the stores. */
function LineRow({
  line,
  onRemove,
  busy,
}: {
  line: SpareLine;
  onRemove: () => void;
  busy: boolean;
}) {
  const t = useWords();
  return (
    <li className="v2-spare-line">
      <span>
        <strong>{line.name}</strong>
        <span className="v2-sub"> · {qty(line.qty, line.unit)}</span>
      </span>
      <span className="v2-crud-actions">
        {line.pending ? <KeyPill tone="neutral" text={t('spares.picker.toMatch')} /> : null}
        {line.sentAt ? (
          <KeyPill tone="neutral" text={t('spares.picker.sent')} />
        ) : (
          <Button disabled={busy} onClick={onRemove}>
            {t('spares.picker.remove')}
          </Button>
        )}
      </span>
    </li>
  );
}

/** One search result: name, code under it, stock now at the end. */
function Result({ spare, onPick, busy }: { spare: Spare; onPick: () => void; busy: boolean }) {
  const t = useWords();
  return (
    <li>
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-spare-result"
        disabled={busy}
        onClick={onPick}
      >
        <span>
          {spare.name}
          <span className="v2-sub">{` ${spare.code}`}</span>
        </span>
        <span className="v2-sub">
          {spare.stockNow === null
            ? t('spares.picker.noStock')
            : t('spares.picker.stock', { qty: qty(spare.stockNow, spare.unit) })}
        </span>
      </button>
    </li>
  );
}

/** The lines of a job and the two writes on them; a write that needs a reason waits in `short`. */
function useJobLines(ticketId: string) {
  const client = useQueryClient();
  const [short, setShort] = useState<{ ask: Ask; message: string } | null>(null);
  const lines = useQuery({
    queryKey: api.ticketKey(ticketId),
    queryFn: () => api.getTicketLines(ticketId),
    retry: false,
  });
  const refresh = () => void client.invalidateQueries({ queryKey: api.ticketKey(ticketId) });
  const add = useMutation({
    mutationFn: ({ ask, overrideReason }: { ask: Ask; overrideReason?: SpareOverrideReason }) =>
      api.addTicketLine(ticketId, {
        id: ask.id,
        qty: ask.qty,
        ...(ask.spareId ? { spareId: ask.spareId } : { typedName: ask.typedName }),
        ...(overrideReason ? { overrideReason } : {}),
      }),
    onSuccess: () => {
      setShort(null);
      refresh();
    },
    onError: (error, { ask }) => {
      if (error instanceof ApiError && error.field === 'overrideReason')
        setShort({ ask, message: error.message });
    },
  });
  const remove = useMutation({ mutationFn: api.voidLine, onSuccess: refresh });
  return { lines, add, remove, short };
}
type JobLines = ReturnType<typeof useJobLines>;

/** Short of stock (ADR 0090, point 4): the server's sentence, the fixed reasons, and Use anyway. */
function ShortOfStock({ job }: { job: JobLines }) {
  const t = useWords();
  const [reason, setReason] = useState('');
  if (!job.short) return null;
  const { ask, message } = job.short;
  return (
    <div className="v2-crud-actions">
      <p className="v2-sub">{message}</p>
      <SelectField
        label={t('spares.picker.reason')}
        all={t('spares.files.choose')}
        value={reason}
        options={SPARE_OVERRIDE_REASONS.map((r) => ({ key: r, label: t(`spares.reason.${r}`) }))}
        onChange={setReason}
      />
      <Button
        disabled={job.add.isPending || reason === ''}
        onClick={() => job.add.mutate({ ask, overrideReason: reason as SpareOverrideReason })}
      >
        {t('spares.picker.anyway')}
      </Button>
    </div>
  );
}

/** The spares found, then the typed name as the last way out: the job is never held up by the list. */
function Results(props: {
  spares: Spare[];
  typed: string;
  busy: boolean;
  ask: (pick: Omit<Ask, 'id' | 'qty'>) => void;
}) {
  const t = useWords();
  const { typed, busy, ask } = props;
  return (
    <ul className="v2-spare-results">
      {props.spares.map((spare) => (
        <Result
          key={spare.id}
          spare={spare}
          busy={busy}
          onPick={() => ask({ spareId: spare.id, label: spare.name })}
        />
      ))}
      <li>
        <Button disabled={busy} onClick={() => ask({ typedName: typed, label: typed })}>
          {t('spares.picker.typed', { name: typed })}
        </Button>
      </li>
    </ul>
  );
}

/** The search and the quantity, the spares found with their stock, and the typed name as the last way out. */
function AddLine({ job }: { job: JobLines }) {
  const t = useWords();
  const [q, setQ] = useState('');
  const [count, setCount] = useState('1');
  const typed = q.trim();
  const n = Number(count);
  const ready = typed.length >= 2 && Number.isFinite(n) && n > 0;
  const found = useQuery({
    queryKey: api.listKey(`pick:${typed}`),
    queryFn: () => api.pickSpares(typed),
    enabled: ready,
  });
  const busy = job.add.isPending || job.remove.isPending;
  const ask = (pick: Omit<Ask, 'id' | 'qty'>) =>
    job.add.mutate(
      { ask: { ...pick, id: crypto.randomUUID(), qty: n } },
      {
        onSuccess: () => {
          setQ('');
          setCount('1');
        },
      },
    );
  return (
    <>
      <div className="v2-crud-actions">
        <label className="v2-crud-field">
          {t('spares.picker.search')}
          <input
            type="search"
            placeholder={t('spares.picker.hint')}
            maxLength={200}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label className="v2-crud-field">
          {t('spares.picker.qty')}
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
      </div>
      {ready ? (
        <Results spares={found.data?.spares ?? []} typed={typed} busy={busy} ask={ask} />
      ) : null}
    </>
  );
}

/**
 * Spares used, on the job close-out and on a closed job (ADR 0090, point 9): each pick is written at once beside the
 * close command, and the report's spare text is written from the lines (`onText`). A login without the spares right,
 * or a phone that cannot reach them, keeps `fallback`: the plain text box.
 */
export function SparesPicker({
  ticketId,
  onText,
  fallback = null,
}: {
  ticketId: string;
  onText?: (text: string) => void;
  fallback?: ReactNode;
}) {
  const t = useWords();
  const job = useJobLines(ticketId);
  const live = (job.lines.data?.lines ?? []).filter((l) => l.voidedAt === null);
  const text = reportText(live);
  const known = job.lines.data !== undefined;
  useEffect(() => {
    if (known) onText?.(text);
  }, [text, known, onText]);
  if (job.lines.isError) return <>{fallback}</>;
  const failed = (job.short ? null : job.add.error) ?? job.remove.error;
  return (
    <Panel title={t('spares.picker.title')}>
      {live.length === 0 ? (
        <p className="v2-sub">{t('spares.picker.none')}</p>
      ) : (
        <ul className="v2-spare-lines">
          {live.map((line) => (
            <LineRow
              key={line.id}
              line={line}
              busy={job.remove.isPending}
              onRemove={() => job.remove.mutate(line.id)}
            />
          ))}
        </ul>
      )}
      <AddLine job={job} />
      <ShortOfStock key={job.short?.ask.id ?? ''} job={job} />
      {failed ? <ErrorNotice error={describeFailure(failed)} /> : null}
    </Panel>
  );
}

/** Whether this login may write spare lines on a job (`spares.issue`): a closed job then shows the picker. */
export function mayIssueSpares(
  me: { role: string; grants?: readonly string[] } | undefined,
): boolean {
  return me !== undefined && canIssueSpares({ role: me.role as Role, grants: me.grants });
}
