import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ActorContext } from '@uptimo/domain';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { isDueKind, type PmOccurrenceListReply } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { http } from '../../../data/index.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { Panel } from '../../../ui/v2/panel.js';
import { useDocHead } from '../doc-head/DocHead.js';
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
import { amcTable, legalTable, LINE_ACTION, PDF_ACTION, pmPlanTable } from './upkeep-records.js';
import { Button } from '../../../ui/v2/button.js';
import { LineForm } from '../services/LineForm.js';
import { newDraft, renewDraft } from '../services/model.js';
import { openLine, useServicesCard, type OpenLine } from '../services/use-card.js';

/**
 * The machine's PM plan, and its AMC, extended warranty and legal compliance records, on the machine page (Bhaven's
 * review rows 44 and 45). The PM plan is read from the PM dates and changed there. AMC, warranty, legal tests and
 * calibrations are added and changed on this card itself (S82, ADR 0343): Add a line, or Change on a line. A login
 * that cannot read Services (head and admin only) sees the PM plan alone.
 */
const PM_PATH = '/analytics/pm-dates';
/** No default: a company prints only the numbers it has typed for its PM plan and machine register (migration 0162). */
const NO_HEAD = { formNo: '', title: '' };

/** The company's own number for a register, and the panel's line for it (none when there is no number). */
function useDocNo(
  register: 'pm' | 'machines',
  t: Translate,
): { doc: string; sub: string | undefined } {
  const doc = useDocHead(register, NO_HEAD).formNo;
  return { doc, sub: doc ? t('review.upkeep.doc', { doc }) : undefined };
}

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
  const pmDoc = useDocNo('pm', t);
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
      sub={pmDoc.sub}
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
            code={code}
            category={category}
            dates={reply.data}
            plans={plans.data.items}
          />
        ) : null}
        <Block
          table={table}
          file={`${code}-pm-plan`}
          doc={pmDoc.doc}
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

/** The open line form, with Renew (or Record the test) above it when a stored line is open. */
function OpenForm(p: {
  card: ReturnType<typeof useServicesCard>;
  open: OpenLine;
  today: string;
  machineId: string;
  code: string;
}) {
  const t = useT();
  const { card, open, today } = p;
  const line = open.line;
  return (
    <>
      {line ? (
        <div className="v2-row v2-gap-8">
          <Button
            small
            onClick={() => card.setOpen({ line, draft: renewDraft(open.draft, line, today) })}
          >
            {isDueKind(line.kind) ? t('services.card.recordTest') : t('services.card.renew')}
          </Button>
        </div>
      ) : null}
      <LineForm
        key={`${line?.id ?? 'new'}-${open.draft.startsOn}`}
        machineId={p.machineId}
        code={p.code}
        draft={open.draft}
        line={line}
        lines={card.lines ?? []}
        types={card.types}
        machines={card.machines}
        onDone={() => card.setOpen(null)}
      />
    </>
  );
}

export function MachineRecords({ machineId, code }: { machineId: string; code: string }) {
  const t = useT();
  const registerDoc = useDocNo('machines', t);
  const card = useServicesCard(machineId);
  const { lines, today, open } = card;
  if (!lines) return null;
  const ctx = { t, c: commonWords(t) };
  const extras = { types: card.typeMap, opens: true };
  const onAction = (id: string) => {
    const line = lines.find((l) => `${LINE_ACTION}${l.id}` === id);
    if (line) card.setOpen(openLine(line, lines, card.typeMap, null));
  };
  const add = () => today && card.setOpen({ draft: newDraft(machineId, today), line: null });
  return (
    <Panel
      title={t('review.upkeep.records.title')}
      sub={registerDoc.sub}
      aside={
        open || !today ? null : (
          <Button tier="secondary" onClick={add}>
            {t('services.card.add')}
          </Button>
        )
      }
    >
      <div className="v2-stack v2-gap-12">
        <Block
          table={amcTable(lines, machineId, ctx, extras)}
          file={`${code}-amc-warranty`}
          doc={registerDoc.doc}
          none={t('review.upkeep.amc.none')}
          onAction={onAction}
        />
        <Block
          table={legalTable(lines, machineId, ctx, extras)}
          file={`${code}-legal-compliance`}
          doc={registerDoc.doc}
          none={t('review.upkeep.legal.none')}
          onAction={onAction}
        />
        {open && today ? (
          <OpenForm card={card} open={open} today={today} machineId={machineId} code={code} />
        ) : null}
      </div>
    </Panel>
  );
}
