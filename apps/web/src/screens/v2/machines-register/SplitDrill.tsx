import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import type { IconName } from '../../../ui/v2/icons.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { kpiCard } from '../figures/point.js';
import { numberIn, type Translate } from '../figures/read.js';
import { commonWords } from '../figures/words.js';
import { registerMachines } from '../rows-behind/live.js';
import {
  KEY_PARAM,
  SPLIT_PARAM,
  asSplitKind,
  breakdownsByMachine,
  parseSplitAction,
  splitDrill,
  type SplitDrillModel,
} from './split-drill.js';
import { TableWithDownload } from './View.js';

const REGISTER_PARAM = 'register';
const FIRST_REGISTER = 'machines';
const ICONS: IconName[] = ['machines', 'list', 'clock'];
const FALLBACK_ICON: IconName = 'list';

/** One drill-down page: its three cards and its tables, each with its own Excel download. */
export function SplitDrillView({
  model,
  register,
  docNo,
}: {
  model: SplitDrillModel;
  register: string;
  docNo: string;
}) {
  return (
    <div className="v2-stack">
      <SectionHead title={model.title} />
      <TileSet
        items={model.kpis.map((kpi, i) => ({
          kpi: kpiCard(`drill-${i}`, ICONS[i] ?? FALLBACK_ICON, kpi, ''),
          n: numberIn(kpi.value) ?? Number.NaN,
        }))}
      />
      {model.tables.map((table) => (
        <TableWithDownload
          key={table.id}
          table={table}
          file={`machines-register-${register}-drill-${table.id}`}
          docNo={docNo}
        />
      ))}
    </div>
  );
}

function useDrillModel(register: string, pick: { kind: string; key: string } | null, t: Translate) {
  const client = useQueryClient();
  const kind = asSplitKind(pick?.kind ?? null);
  const read = useQuery({
    queryKey: ['register-split-drill', register],
    queryFn: () => registerMachines(register, client),
    enabled: kind !== null,
  });
  if (!kind || !pick || !read.data) return { model: null, loading: read.isLoading };
  const { reply, machines } = read.data;
  const ctx = { t, c: commonWords(t), asOf: reply.asOf, broke: breakdownsByMachine(reply) };
  return { model: splitDrill({ kind, key: pick.key }, machines, ctx), loading: false };
}

/**
 * The controller, make and category drill-downs of the live register (Bhaven's review row 31): a split row's button
 * puts `split` and `key` in the address and the page opens over the register; Back returns to it as it was.
 */
export function useSplitDrill(docNo: string): {
  open: (id: string) => void;
  drawer: DrawerSpec | null;
} {
  const { t: i18n } = useTranslation();
  const t: Translate = (key, values) => (values ? i18n(key, values) : i18n(key));
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const register = params.get(REGISTER_PARAM) ?? FIRST_REGISTER;
  const kind = params.get(SPLIT_PARAM);
  const key = params.get(KEY_PARAM);
  const pick = kind && key !== null ? { kind, key } : null;
  const { model, loading } = useDrillModel(register, pick, t);
  const open = (id: string) => {
    const action = parseSplitAction(id);
    if (!action) return;
    const next = new URLSearchParams(params);
    next.set(REGISTER_PARAM, register);
    next.set(SPLIT_PARAM, action.kind);
    next.set(KEY_PARAM, action.key);
    setParams(next, { state: { drillFromRegister: true } });
  };
  const close = () => {
    if ((location.state as { drillFromRegister?: boolean } | null)?.drillFromRegister) {
      void navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(SPLIT_PARAM);
    next.delete(KEY_PARAM);
    setParams(next, { replace: true });
  };
  if (!pick) return { open, drawer: null };
  const missing = t('review.drill.missing', { name: pick.key });
  return {
    open,
    drawer: {
      id: `drill-${pick.kind}-${pick.key}`,
      label: model?.title ?? pick.key,
      onClose: close,
      content: model ? (
        <SplitDrillView model={model} register={register} docNo={docNo} />
      ) : (
        <p className="v2-sub">{loading ? t('review.drill.loading') : missing}</p>
      ),
    },
  };
}
