import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { AuditForm, AuditPackSummary, AuditRegisterSummary } from '@uptimo/shared';
import { defineResource, downloadFile, http, useOnline } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, OfflineState, Skeleton } from '../../../ui/v2/screen-states.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { SaveNote } from '../settings/save-note.js';
import {
  figureCards,
  fixes,
  formsNotSet,
  periodFor,
  PRESETS,
  readyTone,
  type Preset,
} from './model.js';
import './audit-pack.css';

const settings = defineResource<unknown>({ key: 'settings', path: '/api/v1/settings' });

const PDF = 'pdf' as const;
const XLSX = 'xlsx' as const;
const DONE = 'check' as const;
const FIRST: Preset = 'lastMonth';
const FIELDS = ['formNo', 'title', 'revision', 'revisionDate', 'preparedBy', 'approvedBy'] as const;
type Field = (typeof FIELDS)[number];

const today = (): string => new Date().toISOString().slice(0, 10);
const query = (from: string, to: string): string => `from=${from}&to=${to}`;

function Hero({ s, from, to }: { s: AuditPackSummary; from: string; to: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const todo = fixes(s);
  const forms = formsNotSet(s.registers);
  async function make(kind: typeof PDF | typeof XLSX): Promise<void> {
    setBusy(true);
    setFailed(false);
    try {
      await downloadFile(
        `/api/v1/reports/audit-pack.${kind}?${query(from, to)}`,
        `audit-pack-${from}-to-${to}.${kind}`,
      );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const next = forms > 0 ? 'forms' : todo.length > 0 ? 'gaps' : 'print';
  return (
    <Panel title={t('auditpack.ready', { n: s.ready })} sub={t('auditpack.ready.sub')}>
      <div>
        <KeyPill tone={readyTone(s.ready)} text={t('auditpack.ready', { n: s.ready })} />
      </div>
      <h3 className="v2-h3">{t('auditpack.fix')}</h3>
      <div>
        {todo.length === 0 && forms === 0 ? (
          <p className="v2-sub">{t('auditpack.fix.none')}</p>
        ) : null}
        {forms > 0 ? <KeyPill tone="risk" text={t('auditpack.formsNotSet', { n: forms })} /> : null}
        {todo.map((f) => (
          <KeyPill key={f.key} tone={f.tone} text={f.text} />
        ))}
      </div>
      <p className="v2-sub">
        <strong>{t('auditpack.next')}:</strong> {t(`auditpack.next.${next}`)}
      </p>
      <div className="v2-crud-actions">
        <Button primary disabled={busy} onClick={() => void make(PDF)}>
          {busy ? t('auditpack.making') : t('auditpack.make')}
        </Button>
        <Button disabled={busy} onClick={() => void make(XLSX)}>
          {t('auditpack.makeXlsx')}
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="v2-crud-hint">
          {t('auditpack.makeFailed')}
        </p>
      ) : null}
    </Panel>
  );
}

function registerColumns(t: TFunction): Column<AuditRegisterSummary>[] {
  return [
    {
      key: 'register',
      label: t('auditpack.col.register'),
      sortBy: (r) => r.title,
      cell: (r) => (
        <>
          {r.title}
          <span className="v2-crud-sub">{r.clauses}</span>
        </>
      ),
    },
    {
      key: 'ready',
      label: t('auditpack.col.ready'),
      numeric: true,
      sortBy: (r) => r.ready,
      cell: (r) => <KeyPill tone={readyTone(r.ready)} text={`${r.ready}%`} />,
    },
    {
      key: 'rows',
      label: t('auditpack.col.rows'),
      numeric: true,
      sortBy: (r) => r.rows,
      cell: (r) => r.rows,
    },
    {
      key: 'gaps',
      label: t('auditpack.col.gaps'),
      cell: (r) =>
        r.gaps.length + r.headerMissing.length === 0 ? (
          <KeyPill tone="gain" icon={DONE} text={t('auditpack.complete')} />
        ) : (
          <>
            {r.headerMissing.length > 0 ? (
              <KeyPill
                tone="risk"
                text={`${t('auditpack.notSet')}: ${r.headerMissing.join(', ')}`}
              />
            ) : null}
            {r.gaps.map((g) => (
              <KeyPill key={g} tone="loss" text={g} />
            ))}
          </>
        ),
    },
  ];
}

/** Where each register's records are kept: its Open goes there, so a gap can be fixed (the button did nothing). */
const RECORDS_AT: Record<AuditRegisterSummary['id'], string> = {
  machines: '/settings/machines',
  pm: '/analytics/pm-dates',
  breakdowns: '/analytics/breakdowns',
  kpis: '/analytics/reports',
  trend: '/analytics/reports',
  calibration: '/settings/registers',
  spares: '/spares',
  changes: '/settings/audit',
};

function Registers({ rows }: { rows: AuditRegisterSummary[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const columns = registerColumns(t);
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      columns={columns}
      filters={[]}
      text={(r) => `${r.title} ${r.clauses}`}
      onOpen={(r) => navigate(RECORDS_AT[r.id])}
      words={{
        title: t('auditpack.registers'),
        search: t('auditpack.search'),
        showing: t('v2p.showing'),
        noResults: t('v2p.noResults'),
      }}
    />
  );
}

type Draft = Record<string, Record<Field, string>>;

function draftOf(s: AuditPackSummary): Draft {
  const out: Draft = {};
  for (const r of s.registers) {
    const f: AuditForm = s.forms[r.id] ?? {};
    out[r.id] = Object.fromEntries(FIELDS.map((k) => [k, f[k] ?? ''])) as Record<Field, string>;
  }
  return out;
}

function valueOf(draft: Draft): Record<string, AuditForm> {
  const out: Record<string, AuditForm> = {};
  for (const [id, f] of Object.entries(draft)) {
    const clean = Object.fromEntries(
      FIELDS.map((k) => [k, f[k].trim()] as const).filter(([, v]) => v !== ''),
    );
    if (Object.keys(clean).length > 0) out[id] = clean as AuditForm;
  }
  return out;
}

function FormHeaders({ s }: { s: AuditPackSummary }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(s));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'saved' | 'failed' | null>(null);
  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await settings.update('audit.forms', { value: valueOf(draft) });
      setNote('saved');
      await client.invalidateQueries({ queryKey: ['audit-pack'] });
    } catch {
      setNote('failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title={t('auditpack.forms')} sub={t('auditpack.forms.sub')}>
      <form className="v2-crud v2-ap-forms" onSubmit={(e) => void save(e)}>
        {s.registers.map((r) => (
          <fieldset key={r.id} className="v2-crud-form">
            <legend>{r.title}</legend>
            {FIELDS.map((k) => (
              <label key={k} className="v2-crud-field">
                {t(`auditpack.forms.${k}`)}
                <input
                  type={k === 'revisionDate' ? 'date' : 'text'}
                  maxLength={80}
                  value={draft[r.id]?.[k] ?? ''}
                  disabled={busy}
                  onChange={(e) => {
                    setNote(null);
                    setDraft({
                      ...draft,
                      [r.id]: { ...(draft[r.id] as Record<Field, string>), [k]: e.target.value },
                    });
                  }}
                />
              </label>
            ))}
          </fieldset>
        ))}
        <div className="v2-crud-actions">
          <button type="submit" className="v2-btn v2-btn-primary" disabled={busy}>
            {t('auditpack.forms.save')}
          </button>
        </div>
        <SaveNote
          note={note}
          saved={t('auditpack.forms.saved')}
          failed={t('auditpack.forms.failed')}
        />
      </form>
    </Panel>
  );
}

export function AuditPackLoaded({
  s,
  from,
  to,
}: {
  s: AuditPackSummary;
  from: string;
  to: string;
}) {
  const { t } = useTranslation();
  const days = Math.round((Date.parse(s.to) - Date.parse(s.from)) / 86_400_000) + 1;
  return (
    <>
      <Hero s={s} from={from} to={to} />
      <h3 className="v2-h3">{t('auditpack.figures', { n: days })}</h3>
      <TileSet items={figureCards(s, (k, v) => t(k, v ?? {}))} max={5} />
      <Registers rows={s.registers} />
      <FormHeaders key={JSON.stringify(s.forms)} s={s} />
      <p className="v2-crud-hint">{t('auditpack.notIncluded')}</p>
    </>
  );
}

/** Audit pack (ADR 0145): pick a period, see what is ready and what is missing, make the PDF. */
export function AuditPackView() {
  const { t } = useTranslation();
  const online = useOnline();
  const [preset, setPreset] = useState<Preset>(FIRST);
  const [custom, setCustom] = useState({ from: today(), to: today() });
  const { from, to } = preset === 'custom' ? custom : periodFor(preset, today());
  const ok = from !== '' && to !== '' && from <= to;
  const summary = useQuery({
    queryKey: ['audit-pack', from, to],
    queryFn: () => http<AuditPackSummary>(`/api/v1/reports/audit-pack/summary?${query(from, to)}`),
    enabled: ok,
  });
  const retry = () => void summary.refetch();
  return (
    <div className="v2-crud v2-ap">
      <h2 className="v2-h2">{t('auditpack.title')}</h2>
      <p className="v2-crud-hint">{t('auditpack.intro')}</p>
      <SelectField
        label={t('auditpack.period')}
        all={t('auditpack.preset.lastMonth')}
        value={preset === 'lastMonth' ? '' : preset}
        options={PRESETS.filter((p) => p !== 'lastMonth').map((p) => ({
          key: p,
          label: t(`auditpack.preset.${p}`),
        }))}
        onChange={(k) => setPreset((k || FIRST) as Preset)}
      />
      {preset === 'custom' ? (
        <>
          <DateField
            label={t('auditpack.from')}
            value={custom.from}
            onChange={(v) => setCustom({ ...custom, from: v })}
          />
          <DateField
            label={t('auditpack.to')}
            value={custom.to}
            onChange={(v) => setCustom({ ...custom, to: v })}
          />
        </>
      ) : null}
      {summary.data && ok ? (
        <AuditPackLoaded s={summary.data} from={from} to={to} />
      ) : summary.isError ? (
        online ? (
          <ErrorState onRetry={retry} />
        ) : (
          <OfflineState onRetry={retry} />
        )
      ) : (
        <Skeleton />
      )}
    </div>
  );
}
