/* eslint-disable i18next/no-literal-string -- class names, keys and option values only; every visible word goes through t() */
import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlannerChange } from '@uptimo/shared';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import {
  candidates,
  HOUR_CHOICES,
  type BoardModel,
  type PositionRow,
  type Reply,
  type RulerBand,
  type TimelineBar,
} from './model.js';

type Send = (changes: PlannerChange[]) => void;
/** The shift bands take these tones in turn: first, second, third (his orange, blue and purple). */
const TONES = ['watch', 'plan', 'decide'] as const;

const span = (from: number, to: number, axis: number): CSSProperties =>
  ({ '--from': (from / axis) * 100, '--len': ((to - from) / axis) * 100 }) as CSSProperties;
const toneOf = (bands: readonly RulerBand[], code: string): string =>
  TONES[
    Math.max(
      0,
      bands.findIndex((b) => b.code === code),
    ) % TONES.length
  ]!;

/** The ruler: the shift bands over an hour scale that starts when the first shift starts (07:00 to 07:00). */
export function Ruler({ model }: { model: BoardModel }) {
  return (
    <div className="v2-tl-ruler">
      <div className="v2-tl-bands">
        {model.bands.map((b) => (
          <span
            key={b.code}
            className="v2-tl-band"
            data-tone={toneOf(model.bands, b.code)}
            style={span(b.start, b.start + b.length, model.axis)}
          >
            <strong>{b.name}</strong> {b.time}
          </span>
        ))}
      </div>
      <div className="v2-tl-ticks">
        {model.ticks.map((tick) => (
          <span key={tick.at} className="v2-tl-tick" style={span(tick.at, tick.at, model.axis)}>
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  reply: Reply;
  model: BoardModel;
  row: PositionRow;
  send: Send | null;
}

/** A person on a position: the name, the hours badge (overtime warns), a hours choice and "take off" when editing. */
function Pill({ bar, props }: { bar: TimelineBar; props: Props }) {
  const { t } = useTranslation();
  const { row, model, send } = props;
  const where = { positionId: row.position.id, shiftCode: bar.shiftCode, personId: bar.personId! };
  return (
    <div
      className="v2-tl-bar v2-tl-pill"
      data-tone={toneOf(model.bands, bar.shiftCode)}
      data-over={bar.over ? 'yes' : undefined}
      style={{ ...span(bar.start, bar.end, model.axis), '--line': bar.row } as CSSProperties}
    >
      <span className="v2-tl-name">{bar.name}</span>
      <span className="v2-tl-badge">{t('planner.hours', { h: bar.hours })}</span>
      {send ? (
        <>
          <select
            aria-label={t('planner.hours.of', { name: bar.name })}
            value={bar.hours}
            onChange={(e) => {
              const hours = Number(e.target.value);
              send([{ op: 'hours', ...where, hours: hours === 8 ? null : hours }]);
            }}
          >
            {HOUR_CHOICES.map((h) => (
              <option key={h} value={h}>
                {t('planner.hours', { h })}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="v2-row-action"
            aria-label={t('planner.remove.of', { name: bar.name })}
            onClick={() => send([{ op: 'remove', ...where }])}
          >
            {t('planner.remove')}
          </button>
        </>
      ) : null}
    </div>
  );
}

/** A vacancy: a red dashed block; when editing it is the place to put somebody. */
function Vacant({ bar, props, onPick }: { bar: TimelineBar; props: Props; onPick: () => void }) {
  const { t } = useTranslation();
  const { model, send, row } = props;
  const style = { ...span(bar.start, bar.end, model.axis), '--line': bar.row } as CSSProperties;
  const label = (
    <>
      <strong>{t('planner.bar.vacant')}</strong>
      <span>{t('planner.hours', { h: (bar.end - bar.start) / 60 })}</span>
    </>
  );
  return send && row.position.active ? (
    <button
      type="button"
      className="v2-tl-bar v2-tl-vacant"
      style={style}
      aria-label={t('planner.place.on', { position: row.position.label, shift: bar.shiftCode })}
      onClick={onPick}
    >
      {label}
    </button>
  ) : (
    <div className="v2-tl-bar v2-tl-vacant" style={style}>
      {label}
    </div>
  );
}

/** The choice of who to put on a vacant seat: the people the board allows there. */
function Picker({
  reply,
  row,
  shiftCode,
  send,
  done,
}: {
  reply: Reply;
  row: PositionRow;
  shiftCode: string;
  send: Send;
  done: () => void;
}) {
  const { t } = useTranslation();
  const list = useMemo(
    () => candidates(reply, row.position.id, shiftCode),
    [reply, row.position.id, shiftCode],
  );
  return (
    <select
      className="v2-tl-picker"
      autoFocus
      aria-label={t('planner.place.on', { position: row.position.label, shift: shiftCode })}
      value=""
      onBlur={done}
      onChange={(e) => {
        done();
        if (e.target.value)
          send([{ op: 'place', positionId: row.position.id, shiftCode, personId: e.target.value }]);
      }}
    >
      <option value="">{t('planner.place.choose', { n: list.length })}</option>
      {list.map((p) => (
        <option key={p.id} value={p.id}>
          {[p.name, p.cell, p.machineGroup].filter(Boolean).join(' · ')}
        </option>
      ))}
    </select>
  );
}

/** One position on the day's line: its name on the left, its people and vacancies as bars on the ruler. */
export function TimelineRow(props: Props) {
  const { t } = useTranslation();
  const { reply, model, row, send } = props;
  const [picking, setPicking] = useState<string | null>(null);
  return (
    <div className={row.position.active ? 'v2-tl-row' : 'v2-tl-row v2-planner-off'}>
      <div className="v2-tl-label">
        {row.position.machineId && row.machineCode ? (
          <EntityChip kind="machine" id={row.position.machineId} label={row.machineCode} />
        ) : null}
        {row.machineCode === row.position.label ? null : <strong>{row.position.label}</strong>}
        <span className="v2-sub">
          {[
            row.position.section,
            t(`planner.category.${row.position.category}`),
            row.position.team === 'maintenance' ? t('planner.team.maintenance') : null,
            row.position.active ? null : t('planner.position.off'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <div className="v2-tl-track" style={{ '--lines': row.lines } as CSSProperties}>
        {model.bands.map((b) => (
          <span
            key={b.code}
            className="v2-tl-wash"
            data-tone={toneOf(model.bands, b.code)}
            style={span(b.start, b.start + b.length, model.axis)}
          />
        ))}
        {row.bars.map((bar) =>
          bar.personId ? (
            <Pill key={`${bar.shiftCode}-${bar.personId}`} bar={bar} props={props} />
          ) : (
            <Vacant
              key={`${bar.shiftCode}-${bar.start}-${bar.row}`}
              bar={bar}
              props={props}
              onPick={() => setPicking(bar.shiftCode)}
            />
          ),
        )}
      </div>
      {send && picking ? (
        <Picker
          reply={reply}
          row={row}
          shiftCode={picking}
          send={send}
          done={() => setPicking(null)}
        />
      ) : null}
    </div>
  );
}

/** A cell's positions on one ruler. */
export function Timeline({
  reply,
  model,
  group,
  send,
}: {
  reply: Reply;
  model: BoardModel;
  group: BoardModel['groups'][number];
  send: Send | null;
}) {
  return (
    <div className="v2-tl">
      <Ruler model={model} />
      {group.rows.map((row) => (
        <TimelineRow key={row.position.id} reply={reply} model={model} row={row} send={send} />
      ))}
    </div>
  );
}
