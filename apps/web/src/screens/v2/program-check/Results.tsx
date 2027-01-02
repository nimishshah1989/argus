/* eslint-disable i18next/no-literal-string -- column keys, tones, SVG attributes and stop codes only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { Finding, RunResult, Stop, ToolTime } from '@uptimo/domain/machining';
import { DataTable } from '../../../ui/v2/data-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import {
  clock,
  countsOf,
  findingsOf,
  lineLabel,
  topViewOf,
  type CheckForm,
  type Counts,
  type MachineFacts,
  type ToolRow,
} from './model.js';

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="v2-pc-figure" data-tone={tone}>
      <span className="v2-sub">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Summary({ seconds, counts }: { seconds: number; counts: Counts }) {
  const { t } = useTranslation();
  const verdict =
    counts.error > 0
      ? t('program.verdict.errors')
      : counts.warning > 0
        ? t('program.verdict.warnings')
        : t('program.verdict.clean');
  return (
    <Panel title={t('program.result')} sub={verdict}>
      <div className="v2-pc-figures">
        <Figure label={t('program.runTime')} value={clock(seconds)} />
        <Figure
          label={t('program.errors')}
          value={String(counts.error)}
          tone={counts.error ? 'loss' : 'gain'}
        />
        <Figure
          label={t('program.warnings')}
          value={String(counts.warning)}
          tone={counts.warning ? 'risk' : undefined}
        />
        <Figure label={t('program.notices')} value={String(counts.notice)} />
      </div>
    </Panel>
  );
}

/** The person's own blanks in the page's words (the engine's say "not in the tool list", which reads as a fault). */
function what(r: Finding, t: TFunction): string {
  const n = /[TD](\d+)/.exec(r.message)?.[1] ?? '?';
  if (r.code === 'tool-unknown') return t('program.gap.tool', { n });
  if (r.code === 'comp-no-d') return t('program.gap.d', { n });
  return r.message;
}

function Findings({ findings }: { findings: Finding[] }) {
  const { t } = useTranslation();
  return (
    <DataTable
      rows={findings}
      rowKey={(r) => `${r.code}:${r.line}:${r.message}`}
      filters={[]}
      text={(r) => `${r.line + 1} ${r.message}`}
      columns={[
        {
          key: 'level',
          label: t('program.col.level'),
          sortBy: (r) => t(`program.level.${r.level}`),
          cell: (r) => (
            <span className="v2-pc-level" data-level={r.level}>
              {t(`program.level.${r.level}`)}
            </span>
          ),
        },
        {
          key: 'line',
          label: t('program.col.line'),
          numeric: true,
          cell: (r) =>
            r.code === 'span-over-travel' ? t('program.wholeProgram') : String(lineLabel(r.line)),
        },
        { key: 'what', label: t('program.col.what'), prose: true, cell: (r) => what(r, t) },
      ]}
      words={{
        title: t('program.findings'),
        search: t('program.search'),
        showing: t('v2p.showing'),
        noResults: t('program.findings.none'),
        empty: t('program.findings.none'),
      }}
    />
  );
}

function TopView({ result, form }: { result: RunResult; form: CheckForm }) {
  const { t } = useTranslation();
  const view = topViewOf(result.moves, form.block);
  if (!view) return null;
  return (
    <Panel title={t('program.path')} sub={t('program.path.sub')}>
      <svg
        className="v2-pc-path"
        viewBox={view.viewBox}
        role="img"
        aria-label={t('program.path.label')}
        preserveAspectRatio="xMidYMid meet"
      >
        {view.block ? (
          <rect
            className="v2-pc-block"
            x={view.block.x}
            y={view.block.y}
            width={view.block.w}
            height={view.block.h}
          />
        ) : null}
        <path className="v2-pc-rapid" d={view.rapids} />
        <path className="v2-pc-feed" d={view.feeds} />
      </svg>
    </Panel>
  );
}

function Stops({ stops }: { stops: Stop[] }) {
  const { t } = useTranslation();
  return (
    <DataTable
      rows={stops}
      rowKey={(r) => `${r.line}`}
      filters={[]}
      text={(r) => `${r.code} ${r.note ?? ''}`}
      columns={[
        {
          key: 'line',
          label: t('program.col.line'),
          numeric: true,
          cell: (r) => String(lineLabel(r.line)),
        },
        { key: 'stop', label: t('program.col.stop'), sortBy: (r) => r.code, cell: (r) => r.code },
        { key: 'note', label: t('program.col.stopNote'), prose: true, cell: (r) => r.note ?? '' },
      ]}
      words={{
        title: t('program.stops'),
        sub: t('program.stops.sub'),
        search: t('program.search'),
        showing: t('v2p.showing'),
        noResults: t('program.stops.none'),
        empty: t('program.stops.none'),
      }}
    />
  );
}

type TimesProps = { times: ToolTime[]; total: number; tools: readonly ToolRow[] };

function Times({ times, total, tools }: TimesProps) {
  const { t } = useTranslation();
  const note = (r: ToolTime) => tools.find((x) => x.number === r.tool)?.note ?? '';
  const num = (key: string, label: string, pick: (r: ToolTime) => number) => ({
    key,
    label,
    numeric: true,
    sortBy: pick,
    cell: (r: ToolTime) => clock(pick(r)),
  });
  return (
    <DataTable
      rows={times}
      rowKey={(r) => String(r.tool)}
      filters={[]}
      text={(r) => `T${r.tool} ${note(r)}`}
      columns={[
        {
          key: 'tool',
          label: t('program.col.tool'),
          sortBy: (r) => `T${r.tool}`,
          cell: (r) => `T${r.tool}`,
        },
        { key: 'note', label: t('program.col.note'), prose: true, cell: note },
        num('cutting', t('program.col.cutting'), (r) => r.cutting),
        num('total', t('program.col.total'), (r) => r.total),
      ]}
      total={[t('program.total'), '', '', clock(total)]}
      words={{
        title: t('program.times'),
        search: t('program.search'),
        showing: t('v2p.showing'),
        noResults: t('program.tools.none'),
      }}
    />
  );
}

/** What the check found, worst first, then the path, the stops and the time per tool. */
export function Results({
  result,
  form,
  facts,
}: {
  result: RunResult;
  form: CheckForm;
  facts: MachineFacts | null;
}) {
  const { t } = useTranslation();
  const findings = findingsOf(result, facts);
  return (
    <>
      <Summary seconds={result.totalSeconds} counts={countsOf(findings)} />
      <div className="v2-pc-all">
        <Findings findings={findings} />
      </div>
      <TopView result={result} form={form} />
      <div className="v2-pc-all">
        <Stops stops={result.stops} />
      </div>
      <div className="v2-pc-all">
        <Times times={result.times} total={result.totalSeconds} tools={form.tools} />
      </div>
      <p className="v2-sub">{t('program.notChecked')}</p>
    </>
  );
}
