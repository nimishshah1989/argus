/* eslint-disable i18next/no-literal-string -- class names and data attributes only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FloorLine, FloorPersonLog } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { addNote } from './api.js';
import { barParts, clock, dayMonth, flagged, lineWord, type Words } from './model.js';

type Log = FloorPersonLog;

/** The five figures across the top of S77. */
export function DayFigures({ log, t }: { log: Log; t: Words }) {
  const s = log.summary;
  if (!s) return null;
  const tz = log.timeZone;
  const figs = [
    {
      id: 'started',
      value: s.startedAt ? clock(s.startedAt, tz) : '–',
      label: s.startedAt
        ? t('fphone.fig.started', { how: t(`fphone.how.${s.startedHow ?? 'tap'}`) })
        : t('fphone.fig.notStarted'),
    },
    {
      id: 'breaks',
      value: t('fphone.fig.countMin', { count: s.breaks, minutes: s.breakMinutes }),
      label: t('fphone.fig.breaks'),
    },
    {
      id: 'area',
      value: t('fphone.fig.countMin', { count: s.phoneAreaVisits, minutes: s.phoneAreaMinutes }),
      label: t('fphone.fig.area'),
    },
    {
      id: 'quiet',
      value: t('fphone.fig.min', { minutes: s.quietMinutes }),
      label: t('fphone.fig.quiet'),
      look: s.quietMinutes > 0,
    },
    {
      id: 'off',
      value: t('fphone.fig.min', { minutes: s.protectionOffMinutes }),
      label: t('fphone.fig.off'),
      look: s.protectionOffMinutes > 0,
    },
  ];
  return (
    <div className="v2-fp-tiles">
      {figs.map((f) => (
        <section key={f.id} className="v2-card v2-fp-tile" data-look={f.look ? '' : undefined}>
          <div className="v2-fp-tile-value">{f.value}</div>
          <div className="v2-fp-tile-label">{f.label}</div>
        </section>
      ))}
    </div>
  );
}

/** The shift as one coloured bar: green on the floor, blue break, purple phone area, hatched not reporting. */
export function ShiftBar({ log, t }: { log: Log; t: Words }) {
  const parts = barParts(log);
  return (
    <Panel title={t('fphone.bar.title')}>
      {log.shift ? (
        <>
          <div className="v2-fp-bar" role="img" aria-label={t('fphone.bar.title')}>
            {parts.map((p, i) => (
              <span
                key={i}
                className="v2-fp-seg"
                data-kind={p.kind}
                style={{ left: `${p.from}%`, width: `${p.width}%` }}
              />
            ))}
          </div>
          <p className="v2-fp-key">
            {t('fphone.bar.key', {
              start: clock(log.shift.start, log.timeZone),
              end: clock(log.shift.end, log.timeZone),
            })}
          </p>
        </>
      ) : (
        <p className="v2-sub">{t('fphone.bar.noShift')}</p>
      )}
    </Panel>
  );
}

function NoteForm({
  personId,
  aboutId,
  done,
  t,
}: {
  personId: string;
  aboutId: string | null;
  done: () => void;
  t: Words;
}) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const save = useMutation({
    mutationFn: () => addNote(personId, { aboutId, text }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['floor-phones', 'person', personId] });
      done();
    },
  });
  return (
    <div className="v2-fp-noteform">
      <textarea
        aria-label={t('fphone.note.label')}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button primary small disabled={!text.trim() || save.isPending} onClick={() => save.mutate()}>
        {t('fphone.note.save')}
      </Button>
      <Button small onClick={done}>
        {t('fphone.note.cancel')}
      </Button>
      <ErrorNotice error={save.error ? t('fphone.error', { message: save.error.message }) : ''} />
    </div>
  );
}

function LineRow({
  line,
  log,
  canNote,
  t,
}: {
  line: FloorLine;
  log: Log;
  canNote: boolean;
  t: Words;
}) {
  const [writing, setWriting] = useState(false);
  const tz = log.timeZone;
  return (
    <tr className="v2-fp-line" data-flag={flagged(line) ? '' : undefined}>
      <td>{clock(line.at, tz)}</td>
      <td>
        <span className="v2-fp-what">{lineWord(line, t)}</span>
        {line.delayed ? (
          <span className="v2-fp-tag">
            {t('fphone.arrived', { time: clock(line.receivedAt, tz) })}
          </span>
        ) : null}
        {line.notes.map((n) => (
          <p key={n.id} className="v2-fp-note">
            “{n.text}” ·{' '}
            {t('fphone.note.by', { by: n.by, at: `${dayMonth(n.at, tz)} ${clock(n.at, tz)}` })}
          </p>
        ))}
        {writing ? (
          <NoteForm
            personId={log.person.id}
            aboutId={line.id}
            done={() => setWriting(false)}
            t={t}
          />
        ) : null}
      </td>
      <td>
        {canNote && !writing ? (
          <Button small onClick={() => setWriting(true)}>
            {t('fphone.addNote')}
          </Button>
        ) : null}
      </td>
    </tr>
  );
}

/** Every line of the day; nothing can be changed, a note sits beside a line with who wrote it and when. */
export function DayLog({ log, canNote, t }: { log: Log; canNote: boolean; t: Words }) {
  const tz = log.timeZone;
  return (
    <Panel title={t('fphone.log.title')} sub={t('fphone.log.sub')}>
      {log.lines.length === 0 ? <p className="v2-sub">{t('fphone.log.empty')}</p> : null}
      <table className="v2-table v2-fp-log">
        <thead>
          <tr>
            <th scope="col">{t('fphone.col.time')}</th>
            <th scope="col">{t('fphone.col.what')}</th>
            <th scope="col" aria-label={t('fphone.addNote')} />
          </tr>
        </thead>
        <tbody>
          {log.lines.map((line) => (
            <LineRow key={line.id} line={line} log={log} canNote={canNote} t={t} />
          ))}
        </tbody>
      </table>
      {log.dayNotes.length > 0 ? (
        <>
          <h3 className="v2-h3">{t('fphone.dayNotes')}</h3>
          {log.dayNotes.map((n) => (
            <p key={n.id} className="v2-fp-note">
              “{n.text}” ·{' '}
              {t('fphone.note.by', { by: n.by, at: `${dayMonth(n.at, tz)} ${clock(n.at, tz)}` })}
            </p>
          ))}
        </>
      ) : null}
    </Panel>
  );
}
