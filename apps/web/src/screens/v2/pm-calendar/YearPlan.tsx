import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PmCalendarReply, PmOccurrenceListReply } from '@uptimo/shared';
import { tableWorkbookBytes } from '@uptimo/shared/xlsx-table';
import { getConfig } from '../../../api.js';
import { http } from '../../../data/index.js';
import { Icon } from '../../../ui/v2/icons.js';
import { pmStageKey } from '../pm-phase.js';
import { yearPlanSheet, type YearPlanOther, type YearPlanWords } from './year-plan.js';

/** A calendar PM no date holds: a closed job, an open job, or the plan's next due. */
function kindOf(item: PmCalendarReply['items'][number]): YearPlanOther['kind'] {
  if (item.stage === 'done') return 'done';
  return item.ticketId ? 'open' : 'tentative';
}

const othersOn = (calendar: PmCalendarReply): YearPlanOther[] =>
  calendar.items
    .filter((item) => item.occurrenceId === null && !item.typeName)
    .map((item) => ({
      machineId: item.machineId,
      machineCode: item.machineCode,
      // A raised PM job's problem reads "PM due: <plan>"; the plan alone is the job.
      title: item.title.replace(/^PM due: /, ''),
      plannedOn: item.scheduledOn,
      toleranceDays: item.toleranceDays,
      kind: kindOf(item),
      intervalDays: item.intervalDays,
    }));

/** CE-MTN-F-02 is the full PM's plan: the other PM types are not on it (ADR 0278). */
const fullPms = (list: PmOccurrenceListReply, calendar: PmCalendarReply) => ({
  items: list.items.filter((item) => !item.typeName),
  others: othersOn(calendar),
});

const LIST_LIMIT = 2000;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function save(bytes: Uint8Array<ArrayBuffer>, file: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function useWords(year: number, doc: { formNo: string; title: string }) {
  const { t } = useTranslation();
  return (today: string): YearPlanWords => ({
    title: t('pm.year.title', { title: doc.title, year }),
    docLine: doc.formNo ? t('pm.year.doc', { formNo: doc.formNo }) : '',
    note: t('pm.year.note', { today }),
    machine: t('pm.year.machine'),
    category: t('pm.year.category'),
    job: t('pm.year.job'),
    tolerance: t('pm.year.tolerance'),
    planned: (n) => t('pm.year.planned', { n }),
    due: (n) => t('pm.year.due', { n }),
    status: (n) => t('pm.year.status', { n }),
    stage: (stage, job) => t(pmStageKey(stage, job)),
    tentative: t('pm.year.tentative'),
    sheet: t('pm.year.sheet', { year }),
  });
}

/**
 * "Year plan (Excel)" beside the calendar's own download (Bhaven's review PM25/PM26): this year or next, every PM of
 * the year on one row per machine, the dates still ahead marked tentative for the planning department.
 */
export function YearPlan({ doc }: { doc: { formNo: string; title: string } }) {
  const { t } = useTranslation();
  const now = new Date().getFullYear();
  const [year, setYear] = useState(now);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const words = useWords(year, doc);
  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const [list, calendar, config] = await Promise.all([
        http<PmOccurrenceListReply>(
          `/api/v1/pm/occurrences?from=${year - 1}-01-01&to=${year}-12-31`,
        ),
        http<PmCalendarReply>(`/api/v1/pm/calendar?from=${year - 2}-01-01&to=${year}-12-31`),
        getConfig(),
      ]);
      // The server stops at 2,000 dates: a cut list must never pass for the whole year.
      if (list.items.length >= LIST_LIMIT) throw new Error('too many PM dates');
      const sheet = yearPlanSheet(
        { ...fullPms(list, calendar), machines: config.machines, year, today: list.today },
        words(list.today),
      );
      save(tableWorkbookBytes(sheet), `pm-plan-${year}.xlsx`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <span className="v2-select-field">
        <select
          aria-label={t('pm.year.pick')}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          {[now, now + 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </span>
      <button
        type="button"
        className="v2-btn v2-btn-secondary v2-btn-small"
        disabled={busy}
        onClick={() => void run()}
      >
        {/* eslint-disable-next-line i18next/no-literal-string -- an icon name */}
        <Icon name="sheet" size={16} />
        {t('pm.year.button')}
      </button>
      {failed ? <span role="alert">{t('pm.year.failed')}</span> : null}
    </>
  );
}
