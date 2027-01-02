/* eslint-disable i18next/no-literal-string -- option keys, column keys, input types and accept lists only; every visible word goes through t() */
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Controller } from '@uptimo/domain/machining';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { Icon } from '../../../ui/v2/icons.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { AppLink } from '../../../ui/v2/ref-link.js';
import { modelPath } from '../capacity/api.js';
import type { MachineFacts, ToolRow } from './model.js';
import type { Settings } from './Page.js';

export interface BlockText {
  x0: string;
  x1: string;
  y0: string;
  y1: string;
  z0: string;
  z1: string;
}

/** Big enough for any shop-floor program; a larger file is not a program. */
const MAX_FILE = 5_000_000;

function Field({
  label,
  value,
  onChange,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  wide?: boolean;
}) {
  return (
    <label className="v2-pc-field" data-wide={wide || undefined}>
      <span>{label}</span>
      <input
        value={value}
        inputMode="decimal"
        maxLength={9}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function ProgramPanel(p: {
  program: string;
  fileName: string | null;
  checked: boolean;
  stale: boolean;
  onProgram: (text: string, name: string | null) => void;
  onCheck: () => void;
}) {
  const { t } = useTranslation();
  const fileId = useId();
  const lines = p.program ? p.program.split(/\r?\n/).length : 0;
  const open = (file: File | undefined) => {
    if (!file || file.size > MAX_FILE) return;
    void file.text().then((text) => p.onProgram(text, file.name));
  };
  return (
    <Panel title={t('program.program')} sub={t('program.private')}>
      <textarea
        className="v2-pc-program"
        aria-label={t('program.paste')}
        placeholder={t('program.paste')}
        spellCheck={false}
        value={p.program}
        onChange={(e) => p.onProgram(e.target.value, null)}
      />
      <div className="v2-pc-program-foot">
        <span className="v2-sub">
          {[
            p.fileName ? t('program.fileName', { name: p.fileName }) : null,
            lines ? t('program.lines', { count: lines }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <label htmlFor={fileId} className={tierClass('secondary', false)}>
          <Icon name="sheet" size={16} />
          {t('program.file')}
        </label>
        <input
          id={fileId}
          className="v2-pc-file"
          type="file"
          accept=".nc,.txt,.tap,.mpf,.cnc,.ngc,.eia,.min"
          onChange={(e) => {
            open(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button tier="primary" icon="check" disabled={!p.program.trim()} onClick={p.onCheck}>
          {p.checked ? t('program.again') : t('program.check')}
        </Button>
      </div>
      {p.stale ? <p className="v2-sub v2-pc-stale">{t('program.changed')}</p> : null}
    </Panel>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="v2-pc-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Choices({
  settings,
  set,
}: {
  settings: Settings;
  set: (part: Partial<Settings>) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="v2-pc-choice">
        <span className="v2-sub">{t('program.controller')}</span>
        <Segmented<Controller>
          label={t('program.controller')}
          value={settings.controller}
          options={(['mitsubishi-m80', 'fanuc-0i'] as const).map((key) => ({
            key,
            label: t(`program.controller.${key}`),
          }))}
          onChange={(controller) => set({ controller })}
        />
      </div>
      <div className="v2-pc-choice">
        <span className="v2-sub">{t('program.tapFeed')}</span>
        <Segmented<Settings['tapFeed']>
          label={t('program.tapFeed')}
          value={settings.tapFeed}
          options={(['per-minute', 'pitch'] as const).map((key) => ({
            key,
            label: t(`program.tapFeed.${key}`),
          }))}
          onChange={(tapFeed) => set({ tapFeed })}
        />
        <span className="v2-sub">{t('program.tapFeed.sub')}</span>
      </div>
    </>
  );
}

export function MachinePanel({
  facts,
  settings,
  onSettings,
}: {
  facts: MachineFacts | null;
  settings: Settings;
  onSettings: (s: Settings) => void;
}) {
  const { t } = useTranslation();
  const set = (part: Partial<Settings>) => onSettings({ ...settings, ...part });
  const known = (v: number | undefined, key: 'program.mm' | 'program.rpm') =>
    v ? t(key, { value: v.toLocaleString('en-IN') }) : t('program.notKnown');
  return (
    <Panel title={t('program.machine')} sub={t('program.machine.sub')}>
      <dl className="v2-pc-facts">
        <Fact label={t('program.model')}>
          {facts?.modelKey ? (
            <AppLink href={modelPath(facts.modelKey)}>{facts.model ?? facts.modelKey}</AppLink>
          ) : (
            t('program.notKnown')
          )}
        </Fact>
        <Fact label={t('program.xTravel')}>{known(facts?.xTravel, 'program.mm')}</Fact>
        <Fact label={t('program.yTravel')}>{known(facts?.yTravel, 'program.mm')}</Fact>
        <Fact label={t('program.topSpeed')}>{known(facts?.maxRpm, 'program.rpm')}</Fact>
      </dl>
      <Choices settings={settings} set={set} />
      <div className="v2-pc-fields">
        <Field
          label={t('program.rapid')}
          value={settings.rapid}
          onChange={(rapid) => set({ rapid })}
        />
        <Field
          label={t('program.toolChange')}
          value={settings.toolChange}
          onChange={(toolChange) => set({ toolChange })}
        />
      </div>
      <p className="v2-sub">{t('program.startValues')}</p>
    </Panel>
  );
}

export function BlockPanel({
  block,
  onBlock,
}: {
  block: BlockText;
  onBlock: (b: BlockText) => void;
}) {
  const { t } = useTranslation();
  const axis = (a: 'x' | 'y' | 'z') => (
    <div className="v2-pc-fields" key={a}>
      <Field
        label={t('program.block.from', { axis: a.toUpperCase() })}
        value={block[`${a}0`]}
        onChange={(v) => onBlock({ ...block, [`${a}0`]: v })}
      />
      <Field
        label={t('program.block.to', { axis: a.toUpperCase() })}
        value={block[`${a}1`]}
        onChange={(v) => onBlock({ ...block, [`${a}1`]: v })}
      />
    </div>
  );
  return (
    <Panel title={t('program.block')} sub={t('program.block.sub')}>
      {axis('x')}
      {axis('y')}
      {axis('z')}
    </Panel>
  );
}

function NumberCell({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <input
      className="v2-pc-cell-input"
      aria-label={label}
      inputMode="decimal"
      maxLength={7}
      defaultValue={value ?? ''}
      onChange={(e) => {
        const v = Number(e.target.value);
        onChange(e.target.value.trim() && Number.isFinite(v) && v > 0 ? v : null);
      }}
    />
  );
}

function useToolColumns(change: (n: number, part: Partial<ToolRow>) => void): Column<ToolRow>[] {
  const { t } = useTranslation();
  return [
    { key: 'tool', label: t('program.col.tool'), cell: (r) => `T${r.number}` },
    {
      key: 'note',
      label: t('program.col.note'),
      prose: true,
      cell: (r) => (
        <span className="v2-pc-note">
          {r.note ?? ''}
          {r.fromNote ? <small className="v2-sub">{t('program.fromNote')}</small> : null}
          {r.diameter === null ? <small className="v2-sub">{t('program.noDiameter')}</small> : null}
        </span>
      ),
    },
    {
      key: 'diameter',
      label: t('program.col.diameter'),
      cell: (r) => (
        <NumberCell
          label={`T${r.number} ${t('program.col.diameter')}`}
          value={r.diameter}
          onChange={(diameter) => change(r.number, { diameter })}
        />
      ),
    },
    {
      key: 'maxRpm',
      label: t('program.col.maxRpm'),
      cell: (r) => (
        <NumberCell
          label={`T${r.number} ${t('program.col.maxRpm')}`}
          value={r.maxRpm}
          onChange={(maxRpm) => change(r.number, { maxRpm })}
        />
      ),
    },
  ];
}

export function ToolsTable({
  tools,
  onTools,
}: {
  tools: ToolRow[];
  onTools: (t: ToolRow[]) => void;
}) {
  const { t } = useTranslation();
  const change = (n: number, part: Partial<ToolRow>) =>
    onTools(tools.map((row) => (row.number === n ? { ...row, ...part, fromNote: false } : row)));
  return (
    <DataTable
      rows={tools}
      rowKey={(r) => String(r.number)}
      filters={[]}
      text={(r) => `T${r.number} ${r.note ?? ''}`}
      columns={useToolColumns(change)}
      words={{
        title: t('program.tools'),
        sub: t('program.tools.sub'),
        search: t('program.search'),
        showing: t('v2p.showing'),
        noResults: t('program.tools.none'),
        empty: t('program.tools.none'),
      }}
    />
  );
}
