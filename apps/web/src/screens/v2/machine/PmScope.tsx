import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmPlanReply } from '@uptimo/shared';
import { getConfig } from '../../../api.js';
import { http } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { keepText, machinesOfType, spreadOf, type Spread } from './pm-scope.js';

/**
 * S86 (ADR 0348): "Full PM every N days. For which machines?" asked when a planner changes the interval on a machine
 * page. All machines of the type: the type's plan takes the new interval (and this machine's own plan with it), and the
 * machines with their own setting are named, because they keep it. Only this machine: its own plan, as before.
 */
export type Scope = 'all' | 'one';
const ALL: Scope = 'all';
const ONE: Scope = 'one';

function useSpread(machineId: string, category: string, days: number): Spread | null {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const plans = useQuery({
    queryKey: ['pm-plans', 'type', category],
    queryFn: (): Promise<{ items: PmPlanReply[] }> =>
      http(`/api/v1/settings/pm-plans?type=${encodeURIComponent(category)}`),
    retry: false,
  });
  if (!config.data || !plans.data) return null;
  return spreadOf(
    machinesOfType(config.data.machines, category),
    plans.data.items,
    machineId,
    days,
  );
}

function Option(p: { checked: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <label className="v2-target">
      <input type="radio" name="pm-scope" checked={p.checked} onChange={p.onPick} />
      <span className="v2-stack">
        <strong>{p.title}</strong>
        <span className="v2-sub">{p.sub}</span>
      </span>
    </label>
  );
}

type Props = {
  machineId: string;
  code: string;
  category: string;
  days: number;
  before: number | null;
  pending: boolean;
  error: string;
  onSave: (scope: Scope, spread: Spread) => void;
  onBack: () => void;
};

/** The two choices' words: who moves, who keeps their own setting. */
function useWords(p: Props, spread: Spread) {
  const { t } = useTranslation();
  const others = spread.total - 1;
  const keep = keepText(spread.keep, {
    one: (code, days) => t('machineTree.scope.keepOne', { code, days }),
    more: (count) => t('machineTree.scope.keepMore', { count }),
  });
  return {
    title:
      p.before === null
        ? t('machineTree.scope.titleNew', { days: p.days })
        : t('machineTree.scope.title', { days: p.days, before: p.before }),
    all: t('machineTree.scope.all', { count: spread.total, type: p.category }),
    allSub:
      spread.keep.length === 0
        ? t('machineTree.scope.allSub', { count: others, days: p.days })
        : t('machineTree.scope.allKeep', { count: spread.follow.length, days: p.days, keep }),
    one: t('machineTree.scope.one', { code: p.code }),
    oneSub: t('machineTree.scope.oneSub', { code: p.code, count: others }),
    saveAll: t('machineTree.scope.saveAll', { count: spread.total }),
    saveOne: t('machineTree.scope.saveOne', { code: p.code }),
    back: t('machineTree.scope.back'),
  };
}

function Choice({ p, spread }: { p: Props; spread: Spread }) {
  const [scope, setScope] = useState<Scope>('all');
  const w = useWords(p, spread);
  return (
    <fieldset className="v2-crud-field">
      <legend>{w.title}</legend>
      <Option checked={scope === 'all'} onPick={() => setScope(ALL)} title={w.all} sub={w.allSub} />
      <Option checked={scope === 'one'} onPick={() => setScope(ONE)} title={w.one} sub={w.oneSub} />
      <div className="v2-row v2-gap-8">
        <Button primary small disabled={p.pending} onClick={() => p.onSave(scope, spread)}>
          {scope === 'all' ? w.saveAll : w.saveOne}
        </Button>
        <Button small disabled={p.pending} onClick={p.onBack}>
          {w.back}
        </Button>
      </div>
      <ErrorNotice error={p.error} />
    </fieldset>
  );
}

export function PmScope(p: Props) {
  const { t } = useTranslation();
  const spread = useSpread(p.machineId, p.category, p.days);
  if (!spread) return <p className="v2-sub">{t('machineTree.scope.loading')}</p>;
  return <Choice p={p} spread={spread} />;
}
