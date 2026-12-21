import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { AssetRegisterReply, PmOccurrenceListReply } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { http } from '../../../data/index.js';
import { holds } from '../../../data/viewer.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { Panel } from '../../../ui/v2/panel.js';
import { commonWords } from '../figures/words.js';
import type { Translate } from '../figures/read.js';
import type { TableModel } from '../figures/table.js';
import { sheetsOf } from '../machines-register/sweep.js';
import { amcTable, legalTable, pmPlanTable } from './upkeep-records.js';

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
}: {
  table: TableModel;
  file: string;
  doc: string;
  none: string;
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

export function MachinePmPlan({ machineId, code }: { machineId: string; code: string }) {
  const t = useT();
  const reply = useQuery({
    queryKey: ['pm-dates', 'machine', machineId],
    queryFn: (): Promise<PmOccurrenceListReply> =>
      http(`/api/v1/pm/occurrences?machineId=${encodeURIComponent(machineId)}`),
  });
  if (!reply.data) return null;
  const table = pmPlanTable(reply.data.items, { t, c: commonWords(t) });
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
      <Block
        table={table}
        file={`${code}-pm-plan`}
        doc={PM_DOC}
        none={t('review.upkeep.pm.none')}
      />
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
        <Link to={REGISTERS_PATH} className="v2-btn">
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
