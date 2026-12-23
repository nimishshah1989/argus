import { useEffect, useId, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ChoiceControl } from '../../../ui/v2/choice-control.js';
import { Icon } from '../../../ui/v2/icons.js';
import type { CompareKind, CompareParams } from './model.js';

/**
 * Compare's one row (Bhavin, 23 Dec): the machine type first, then the machines of that type in one searchable field,
 * each picked machine a chip that a tap removes. Only machines of one type are compared, so there is one field, not a
 * "first" and a "second" box. Changing the type clears the picks; the second pick opens the comparison.
 */

/** How many machines the engine compares at once. */
export const PICKS = 2;

export type PickState = { kind: string; picks: string[] };

/** The type a machine belongs to, by code; '' when no type lists it. */
export function kindOf(kinds: readonly CompareKind[], code: string): string {
  return kinds.find((kind) => kind.codes.includes(code))?.name ?? '';
}

/**
 * Where the row starts: the shown pair's type with both of its machines picked; or, arriving with one machine
 * (`?a=` alone, from that machine's page), its type with that machine picked.
 */
export function pickStart(
  kinds: readonly CompareKind[],
  pair: CompareParams,
  start = '',
): PickState {
  const own = kindOf(kinds, start);
  if (own) return { kind: own, picks: [start] };
  const kind = kindOf(kinds, pair.a) || (kinds[0]?.name ?? '');
  const picks = [pair.a, pair.b].filter((code) => code && kindOf(kinds, code) === kind);
  return { kind, picks };
}

/** A type picked: no machines picked yet (machines of another type cannot be compared with it). */
export function chooseKind(state: PickState, kind: string): PickState {
  return kind === state.kind ? state : { kind, picks: [] };
}

/** A machine added, unless it is already picked or the row is full. */
export function addPick(state: PickState, code: string): PickState {
  if (!code || state.picks.includes(code) || state.picks.length >= PICKS) return state;
  return { ...state, picks: [...state.picks, code] };
}

export function removePick(state: PickState, code: string): PickState {
  return { ...state, picks: state.picks.filter((pick) => pick !== code) };
}

/** The pair to open once two machines are picked; null before. */
export function pairOf(state: PickState): CompareParams | null {
  const [a, b] = state.picks;
  return a && b ? { a, b } : null;
}

/** The line under the row: what is left to do, or why the type cannot be compared. */
function hintOf(state: PickState, kind: CompareKind | undefined, t: TFunction): string | null {
  if (kind && kind.codes.length < 2)
    return t('v2cmp.oneOnly', { kind: kind.name, code: kind.codes[0] ?? '' });
  if (state.picks.length >= PICKS) return null;
  const left =
    state.picks.length === 0
      ? t('v2cmp.pickTwo', { kind: state.kind })
      : t('v2cmp.pickOne', { kind: state.kind });
  // A type not yet known (the list still loading) leaves a gap where its name goes.
  return left.replace(/\s+/g, ' ');
}

function Chips({
  picks,
  onRemove,
}: {
  picks: readonly string[];
  onRemove: (code: string) => void;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <div className="v2-chips">
      {picks.map((code) => (
        <button
          key={code}
          type="button"
          className="v2-chip"
          aria-pressed="true"
          aria-label={t('v2cmp.remove', { code: code })}
          onClick={() => onRemove(code)}
        >
          <span className="v2-row v2-gap-6">
            {
              code // ui-allow: entity-code a chip that removes the pick; the boxes below link the machines
            }
            {/* eslint-disable-next-line i18next/no-literal-string -- an icon name, not copy */}
            <Icon name="close" size={14} />
          </span>
        </button>
      ))}
    </div>
  );
}

/** The type's machines: the picked ones as chips, then one searchable field to add the next. */
function MachineField({
  state,
  kind,
  onChange,
}: {
  state: PickState;
  kind: CompareKind | undefined;
  onChange: (next: PickState) => void;
}): ReactNode {
  const { t } = useTranslation();
  const machineId = useId();
  const change = onChange;
  const left = (kind?.codes ?? []).filter((code) => !state.picks.includes(code));
  const full = state.picks.length >= PICKS;
  return (
    <div className="v2-select-field">
      <label htmlFor={machineId}>{t('v2cmp.machines', { kind: state.kind })}</label>
      <div className="v2-row v2-gap-8">
        <Chips picks={state.picks} onRemove={(code) => change(removePick(state, code))} />
        {full || left.length === 0 || (kind?.codes.length ?? 0) < PICKS ? null : (
          <ChoiceControl
            id={machineId}
            ariaLabel={t('v2cmp.add')}
            className="v2-ss-compact"
            value=""
            options={left.map((code) => ({ value: code, label: code }))}
            empty={t('v2cmp.add')}
            onChange={(code) => change(addPick(state, code))}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The row. `pair` is the comparison on screen; the row keeps its own picks until two are chosen, then calls `onPick`.
 * Draw it with a `key` of the shown pair so a new pair (the address, Back) starts the row again.
 */
export function ComparePicker({
  kinds,
  pair,
  start,
  onPick,
  onPending,
}: {
  kinds: readonly CompareKind[];
  pair: CompareParams;
  /** One machine asked for alone (`?a=` with no `b`): the row starts with it picked. */
  start?: string;
  onPick: (pair: CompareParams) => void;
  /** True while fewer than two machines are picked: the page hides the old pair's figures until the new pair opens. */
  onPending?: (pending: boolean) => void;
}): ReactNode {
  const { t } = useTranslation();
  const kindId = useId();
  const [state, setState] = useState(() => pickStart(kinds, pair, start));
  const kind = kinds.find((k) => k.name === state.kind);
  const change = (next: PickState) => {
    setState(next);
    const open = pairOf(next);
    if (open && (open.a !== pair.a || open.b !== pair.b)) onPick(open);
  };
  const hint = hintOf(state, kind, t);
  const pending = state.picks.length < PICKS;
  useEffect(() => onPending?.(pending), [pending, onPending]);
  return (
    <div className="v2-stack v2-gap-8">
      <div className="v2-row v2-gap-12">
        {kinds.length > 1 || state.kind ? (
          <div className="v2-select-field">
            <label htmlFor={kindId}>{t('v2cmp.kind')}</label>
            <ChoiceControl
              id={kindId}
              ariaLabel={t('v2cmp.kind')}
              className="v2-ss-compact"
              value={state.kind}
              options={kinds.map((k) => ({
                value: k.name,
                label: t('v2cmp.kindOption', { kind: k.name, count: k.codes.length }),
              }))}
              empty={t('v2cmp.kind')}
              onChange={(name) => (name ? change(chooseKind(state, name)) : undefined)}
            />
          </div>
        ) : null}
        <MachineField state={state} kind={kind} onChange={change} />
      </div>
      {hint ? (
        <p className="v2-sub" role="status">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
