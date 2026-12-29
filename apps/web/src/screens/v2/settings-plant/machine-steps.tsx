/* eslint-disable i18next/no-literal-string -- address keys and typed unions only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { MachineReply } from '@uptimo/shared/plant-settings';
import { searchMatches } from '@uptimo/domain/search';
import { Icon } from '../../../ui/v2/icons.js';
import { EmptyState } from '../../../ui/v2/screen-states.js';
import { machineKind, segmentKey, type MachineKind } from '../../../ui/v2/segment.js';
import { NONE, type AreaNode, type TreePick } from './tree-model.js';

/**
 * Settings > Machines step by step (29 Dec 2026, Nimish: "the selection becomes sequential ... not all machines
 * visible at one point in time"): areas, then an area's types, then a type's machines. Each step has its own address
 * (`?area=&type=`, or `?all=1`, or `?q=`), so Back and a shared link keep it.
 */
export interface Steps {
  pick: TreePick;
  /** The whole list (`?all=1`), or the machines ticked a step up (`?tick=`). */
  all: boolean;
  /** Typed in the search box: every machine whose code or type matches. */
  q: string;
  /** Ticked areas (`a:<area>`) and types (`t:<area>|<type>`). */
  ticks: string[];
}

const TICK = 'tick';

export function useSteps(): [Steps, (next: Partial<Steps>) => void] {
  const [params, setParams] = useSearchParams();
  const area = params.get('area') ?? undefined;
  const type = params.get('type') ?? undefined;
  const steps: Steps = {
    pick: { ...(area ? { area } : {}), ...(area && type ? { type } : {}) },
    all: params.get('all') === '1',
    q: params.get('q') ?? '',
    ticks: (params.get(TICK) ?? '').split(',').filter(Boolean),
  };
  const go = (next: Partial<Steps>) =>
    setParams((now) => {
      const out = new URLSearchParams(now);
      const set = (key: string, value: string | undefined) =>
        value ? out.set(key, value) : out.delete(key);
      if (next.pick) {
        set('area', next.pick.area);
        set('type', next.pick.type);
      }
      if (next.all !== undefined) set('all', next.all ? '1' : undefined);
      if (next.q !== undefined) set('q', next.q);
      if (next.ticks !== undefined) set(TICK, next.ticks.join(','));
      return out;
    });
  return [steps, go];
}

const areaOf = (m: MachineReply) => m.segmentId ?? NONE;
const typeOf = (m: MachineReply) => (m.category ?? '').trim() || NONE;
export const areaTick = (area: string) => `a:${area}`;
export const typeTick = (area: string, type: string) => `t:${area}|${type}`;

/** Whether a machine is under one of the ticked areas or types. */
export function inTicks(ticks: readonly string[], m: MachineReply): boolean {
  return ticks.includes(areaTick(areaOf(m))) || ticks.includes(typeTick(areaOf(m), typeOf(m)));
}

/** "VC10" finds VC-10, words in any order, a small typo forgiven: the app's one search rule (ADR 0353). */
export function matchesMachine(q: string, m: MachineReply): boolean {
  return !q.trim() || searchMatches(q, [m.code, m.category]);
}

/** The kind most of these machines are (ADR 0150): the card wears its icon and colour, as the machine chips do. */
export function kindOfMany(machines: readonly MachineReply[]): MachineKind {
  const counts = new Map<MachineKind, number>();
  for (const m of machines) {
    const kind = machineKind({ category: m.category, seg: segmentKey(m.category), code: m.code });
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'other';
}

/** One step's cards: kind icon, name, count, an arrow (it opens), a tick for the whole card, a warning only if needed. */
function Card(p: {
  name: string;
  count: number;
  unset: number;
  kind: MachineKind;
  ticked: boolean;
  onOpen: () => void;
  onTick: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <li className="v2-msteps-card" data-mkind={p.kind}>
      <input
        type="checkbox"
        aria-label={t('machineSteps.tick', { name: p.name })}
        checked={p.ticked}
        onChange={(e) => p.onTick(e.target.checked)}
      />
      <button type="button" onClick={p.onOpen}>
        <span className="v2-msteps-icon" aria-hidden="true">
          <Icon name={p.kind === 'other' ? 'machines' : p.kind} size={20} />
        </span>
        <span className="v2-msteps-text">
          <strong>{p.name}</strong>
          <span className="v2-msteps-count">{t('machineSteps.count', { count: p.count })}</span>
          {p.unset > 0 ? (
            <span className="v2-msteps-warn">
              <Icon name="alert" size={14} />
              {t('machineSteps.unset', { count: p.unset })}
            </span>
          ) : null}
        </span>
        <Icon name="chevronRight" size={18} />
      </button>
    </li>
  );
}

const unsetIn = (machines: readonly MachineReply[], test: (m: MachineReply) => boolean) =>
  machines.filter((m) => m.active && test(m) && m.criticality == null).length;

/** Step 1: every area of the plant. */
export function AreaCards(p: {
  tree: AreaNode[];
  machines: readonly MachineReply[];
  steps: Steps;
  go: (next: Partial<Steps>) => void;
}) {
  const { t } = useTranslation();
  // A new company has no machines yet: say so, as every other empty list does, instead of a blank step.
  if (p.tree.length === 0) return <EmptyState text={t('plant.machines.empty')} />;
  return (
    <ul className="v2-msteps-cards" aria-label={t('machineSteps.areas')}>
      {p.tree.map((node) => (
        <Card
          key={node.area}
          name={node.area === NONE ? t('machineTree.noArea') : node.name}
          count={node.count}
          unset={unsetIn(p.machines, (m) => areaOf(m) === node.area)}
          kind={kindOfMany(p.machines.filter((m) => m.active && areaOf(m) === node.area))}
          ticked={p.steps.ticks.includes(areaTick(node.area))}
          onOpen={() => p.go({ pick: { area: node.area } })}
          onTick={(on) => p.go({ ticks: toggle(p.steps.ticks, areaTick(node.area), on) })}
        />
      ))}
    </ul>
  );
}

/** Step 2: the types inside one area. */
export function TypeCards(p: {
  node: AreaNode;
  machines: readonly MachineReply[];
  steps: Steps;
  go: (next: Partial<Steps>) => void;
}) {
  const { t } = useTranslation();
  const { area } = p.node;
  return (
    <ul className="v2-msteps-cards" aria-label={t('machineSteps.types')}>
      {p.node.types.map((node) => (
        <Card
          key={node.type}
          name={node.type === NONE ? t('machineTree.noType') : node.type}
          count={node.count}
          unset={unsetIn(p.machines, (m) => areaOf(m) === area && typeOf(m) === node.type)}
          kind={kindOfMany(
            p.machines.filter((m) => m.active && areaOf(m) === area && typeOf(m) === node.type),
          )}
          ticked={p.steps.ticks.includes(typeTick(area, node.type))}
          onOpen={() => p.go({ pick: { area, type: node.type } })}
          onTick={(on) => p.go({ ticks: toggle(p.steps.ticks, typeTick(area, node.type), on) })}
        />
      ))}
    </ul>
  );
}

const toggle = (ticks: readonly string[], key: string, on: boolean) =>
  on ? [...new Set([...ticks, key])] : ticks.filter((k) => k !== key);

type Part = { label: string; to: string | null };

const areaName = (tree: AreaNode[], area: string, t: TFunction) =>
  area === NONE ? t('machineTree.noArea') : (tree.find((n) => n.area === area)?.name ?? '');

const typeName = (type: string, t: TFunction) => (type === NONE ? t('machineTree.noType') : type);

/** The path's parts: Machines, then the area and the type when chosen; the last is where you are (no link). */
function partsOf(tree: AreaNode[], steps: Steps, t: TFunction): Part[] {
  const { area, type } = steps.pick;
  const away = Boolean(area || steps.all || steps.q);
  const parts: Part[] = [{ label: t('machineSteps.root'), to: away ? '?' : null }];
  if (steps.all && !area) return [...parts, { label: t('machineSteps.everyMachine'), to: null }];
  if (!area) return parts;
  parts.push({
    label: areaName(tree, area, t),
    to: type ? `?area=${encodeURIComponent(area)}` : null,
  });
  return type ? [...parts, { label: typeName(type, t), to: null }] : parts;
}

/** The path at the top: All areas > area > type, each part a link back to its step. */
export function StepPath(p: { tree: AreaNode[]; steps: Steps }) {
  const { t } = useTranslation();
  const parts = partsOf(p.tree, p.steps, t);
  return (
    <nav aria-label={t('machineSteps.path')} className="v2-msteps-path">
      <ol>
        {parts.map((part, i) => (
          <li key={i}>
            {part.to ? (
              <Link to={part.to} className="v2-link">
                {part.label}
              </Link>
            ) : (
              <span aria-current="location">{part.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** One search on every step: a code or a type, straight to the machines. */
export function StepSearch(p: { steps: Steps; go: (next: Partial<Steps>) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(p.steps.q);
  return (
    <label className="v2-table-search v2-msteps-search">
      <Icon name="search" />
      <input
        type="search"
        aria-label={t('machineSteps.search')}
        placeholder={t('machineSteps.search')}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          p.go({ q: e.target.value.trim() });
        }}
      />
    </label>
  );
}

/** Under the cards: what is ticked, and the way to change those machines; a quiet way to the whole list. */
export function StepFoot(p: {
  count: number;
  steps: Steps;
  go: (next: Partial<Steps>) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="v2-msteps-foot">
      {p.count > 0 ? (
        <>
          <span>{t('machineSteps.ticked', { count: p.count })}</span>
          <button
            type="button"
            className="v2-btn v2-btn-primary"
            onClick={() => p.go({ all: true, pick: {} })}
          >
            {t('machineSteps.change')}
          </button>
          <button
            type="button"
            className="v2-btn v2-btn-secondary"
            onClick={() => p.go({ ticks: [] })}
          >
            {t('machineSteps.clear')}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="v2-btn v2-btn-tertiary"
          onClick={() => p.go({ all: true, pick: {} })}
        >
          {t('machineSteps.showAll')}
        </button>
      )}
      <Link to="/settings/groups" className="v2-link">
        {t('machineTree.groups')}
      </Link>
      {p.children}
    </div>
  );
}
