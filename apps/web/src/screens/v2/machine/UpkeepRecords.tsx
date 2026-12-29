import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ActorContext } from '@uptimo/domain';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { AssetRegisterReply, PmOccurrenceListReply } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { holds, http } from '../../../data/index.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { Panel } from '../../../ui/v2/panel.js';
import { commonWords } from '../figures/words.js';
import type { Translate } from '../figures/read.js';
import type { TableModel } from '../figures/table.js';
import { sheetsOf } from '../machines-register/sweep.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { listMachinePmPlans, PLANS_KEY } from '../pm-dates/api.js';
import { PmDateDetail } from '../pm-dates/Detail.js';
import { actorOf } from '../pm-dates/model.js';
import { MachinePmTypes } from '../pm-types/MachineTypes.js';
import { PmPlanning } from './PmPlanning.js';
import { PmNextStep } from './pm-next-step.js';
import { downloadPmPdf } from '../ticket/parts/PmSignoff.js';
import { amcTable, legalTable, PDF_ACTION, pmPlanTable } from './upkeep-records.js';

/**
 * The machine's PM plan, and its AMC, extended warranty and legal compliance records, on the machine page (Bhaven's
 * review rows 44 and 45). They are read from the PM dates and the Settings registers, and changed there: each block
 * links to the page where its rows are kept. A login that cannot read the registers (they are head and admin only)
 * sees the PM plan alone.
 */
const PM_PATH = '/analytics/pm-dates';
const REGISTERS_PATH = '/settings/registers';
const PM_DOC = 'CE-MTN-F-02';
const REGISTER_DOC = 'CE-MTN-F-01';

function useT(): Translate {
  const { t: i18n } = useTranslation();
  return (key, values) => (values ? i18n(key, values) : i18n(key));
}

function Block({
  table,
  file,
  doc,
  none,
  onAction,
}: {
  table: TableModel;
  file: string;
  doc: string;
  none: string;
  onAction?: (id: string) => void;
}) {
  if (table.rows.length === 0)
    return (
      <div className="v2-stack v2-gap-8">
        <h3 className="v2-h3">{table.title}</h3>
        <p className="v2-sub">{none}</p>
      </div>
    );
  return (
    <EngineTable
      table={table}
      onAction={onAction}
      aside={
        <DownloadExcel
          file={`${file}-${new Date().toISOString().slice(0, 10)}`}
          sheets={sheetsOf([table])}
          docRef={doc}
        />
      }
    />
  );
}

/** The planned date open as a full page, kept in step with the list so a move shows at once. */
function useOpenDate(
  reply: PmOccurrenceListReply | undefined,
  actor: ActorContext | null,
  onDrawer: ((drawer: DrawerSpec | null) => void) | undefined,
): (id: string) => void {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? reply?.items.find((item) => item.id === openId) : undefined;
  useEffect(() => {
    if (!onDrawer) return;
    if (!open || !reply || !actor) {
      onDrawer(null);
      return;
    }
    onDrawer({
      id: `pm-date:${open.id}`,
      label: t('pmdates.drawer', { machine: open.machineCode, plan: open.planTitle }),
      onClose: () => setOpenId(null),
      content: <PmDateDetail item={open} reply={reply} actor={actor} />,
    });
  }, [open, reply, actor, onDrawer, t]);
  return setOpenId;
}

const useMachineDates = (machineId: string) =>
  useQuery({
    queryKey: ['pm-dates', 'machine', machineId],
    queryFn: (): Promise<PmOccurrenceListReply> =>
      http(`/api/v1/pm/occurrences?machineId=${encodeURIComponent(machineId)}`),
  });

/** The login, and the PM plans when it plans PMs: only a planner (head, admin) reads them, the rest would get a 403. */
function usePlanner(machineId: string, category: string) {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const actor = useMemo(() => (me ? actorOf(me) : null), [me]);
  const canPlan = actor !== null && canPlanPm(actor);
  // Only this machine's plan and its type's fallback, not every plan with its checklist (833 KB at 195 machines).
  const plans = useQuery({
    queryKey: [...PLANS_KEY, 'machine', machineId, category],
    queryFn: () => listMachinePmPlans(machineId, category),
    enabled: canPlan,
    retry: false,
  });
  return { actor, plans, canPlan };
}

export function MachinePmPlan({
  machineId,
  code,
  category,
  onDrawer,
}: {
  machineId: string;
  code: string;
  category: string;
  onDrawer?: (drawer: DrawerSpec | null) => void;
}) {
  const t = useT();
  const { actor, plans, canPlan } = usePlanner(machineId, category);
  const reply = useMachineDates(machineId);
  const openDate = useOpenDate(reply.data, actor, onDrawer);
  if (!reply.data) return null;
  const table = pmPlanTable(
    reply.data.items,
    { t, c: commonWords(t) },
    actor !== null && !!onDrawer,
  );
  return (
    <Panel
      title={t('review.upkeep.pm.panel')}
      sub={t('review.upkeep.doc', { doc: PM_DOC })}
      aside={
        <Link to={PM_PATH} className="v2-btn">
          {t('review.upkeep.pm.change')}
        </Link>
      }
    >
      <div className="v2-stack v2-gap-12">
        <PmNextStep reply={reply.data} actor={actor} />
        <MachinePmTypes {...{ machineId, code, canPlan }} />
        {plans.data ? (
          <PmPlanning
            machineId={machineId}
            category={category}
            dates={reply.data}
            plans={plans.data.items}
          />
        ) : null}
        <Block
          table={table}
          file={`${code}-pm-plan`}
          doc={PM_DOC}
          none={t('review.upkeep.pm.none')}
          onAction={(id) => {
            if (!id.startsWith(PDF_ACTION)) return openDate(id);
            const ticketId = id.slice(PDF_ACTION.length);
            const ref = reply.data?.items.find((item) => item.ticket?.id === ticketId)?.ticket?.ref;
            void downloadPmPdf({ id: ticketId, ref: ref ?? null });
          }}
        />
      </div>
    </Panel>
  );
}

export function MachineRecords({ machineId, code }: { machineId: string; code: string }) {
  const t = useT();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  // Only a login that may read the registers asks for them: the rest would get a 403 on every open.
  const reply = useQuery({
    queryKey: ['settings', 'registers'],
    queryFn: (): Promise<{ items: AssetRegisterReply[] }> => http('/api/v1/settings/registers'),
    enabled: holds(me.data?.user.role, 'settings.lists'),
    retry: false,
  });
  if (!reply.data) return null;
  const ctx = { t, c: commonWords(t) };
  return (
    <Panel
      title={t('review.upkeep.records.title')}
      sub={t('review.upkeep.doc', { doc: REGISTER_DOC })}
      aside={
        <Link
          to={`${REGISTERS_PATH}?add=registers&machineId=${encodeURIComponent(machineId)}`}
          className="v2-btn"
        >
          {t('review.upkeep.records.change')}
        </Link>
      }
    >
      <div className="v2-stack v2-gap-12">
        <Block
          table={amcTable(reply.data.items, machineId, ctx)}
          file={`${code}-amc-warranty`}
          doc={REGISTER_DOC}
          none={t('review.upkeep.amc.none')}
        />
        <Block
          table={legalTable(reply.data.items, machineId, ctx)}
          file={`${code}-legal-compliance`}
          doc={REGISTER_DOC}
          none={t('review.upkeep.legal.none')}
        />
      </div>
    </Panel>
  );
}
