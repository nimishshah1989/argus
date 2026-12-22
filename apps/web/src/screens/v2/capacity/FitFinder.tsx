/* eslint-disable i18next/no-literal-string -- column keys, tones, ids and option values only; every visible word goes through t() */
import { useState } from 'react';
import type { CapacityReply } from '@uptimo/shared/machine-specs';
import './capacity.css';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { fitLines, partOf, type FitLine } from './model.js';
import { Chips, useWords } from './Tables.js';

type Shape = 'block' | 'round';
const FIELDS: Record<Shape, readonly string[]> = {
  block: ['length', 'width', 'height', 'weight'],
  round: ['diameter', 'length', 'weight'],
};
const TONE = { fits: 'gain', check: 'decide', no: 'loss', unknown: 'neutral' } as const;

type T = ReturnType<typeof useWords>['t'];

function fitColumns(t: T): Column<FitLine>[] {
  return [
    {
      key: 'machine',
      label: t('capacity.col.machine'),
      cell: (l) => <Chips machines={[l.machine]} />,
      sortBy: (l) => l.machine.code,
    },
    { key: 'kind', label: t('capacity.col.kind'), cell: (l) => l.machine.category ?? '' },
    {
      key: 'model',
      label: t('capacity.col.model'),
      cell: (l) => l.model?.name ?? l.machine.model ?? '',
    },
    {
      key: 'answer',
      label: t('capacity.col.answer'),
      cell: (l) => (
        <span className={`v2-pill v2-pill-${TONE[l.fit.verdict]}`}>
          {t(`capacity.verdict.${l.fit.verdict}`)}
        </span>
      ),
    },
    {
      key: 'why',
      label: t('capacity.col.why'),
      prose: true,
      cell: (l) => l.fit.reasons.map((r) => t(`capacity.reason.${r}`)).join('; '),
    },
  ];
}

function PartForm(p: {
  shape: Shape;
  setShape: (s: Shape) => void;
  fields: Record<string, string>;
  setFields: (f: Record<string, string>) => void;
}) {
  const { t } = useWords();
  return (
    <div className="v2-crud-form">
      <Segmented
        label={t('capacity.fit.shape')}
        value={p.shape}
        options={[
          { key: 'block', label: t('capacity.fit.block') },
          { key: 'round', label: t('capacity.fit.round') },
        ]}
        onChange={p.setShape}
      />
      <div className="v2-cap-fields">
        {FIELDS[p.shape].map((key) => (
          <label key={key} className="v2-crud-field">
            {t(`capacity.fit.${key}`)}
            <input
              type="number"
              min={0}
              inputMode="decimal"
              value={p.fields[key] ?? ''}
              onChange={(e) => p.setFields({ ...p.fields, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

/** Find a machine for a part (ADR 0280): its size and weight against every machine whose model has specs. */
export function FitFinder({ reply }: { reply: CapacityReply }) {
  const { t, words } = useWords();
  const [shape, setShape] = useState<Shape>('block');
  const [fields, setFields] = useState<Record<string, string>>({});
  const part = partOf(shape, fields);
  const lines = part ? fitLines(reply, part) : [];
  const count = (verdict: FitLine['fit']['verdict']) =>
    lines.filter((l) => l.fit.verdict === verdict).length;
  return (
    <Panel title={t('capacity.fit.title')} sub={t('capacity.fit.sub')}>
      <PartForm shape={shape} setShape={setShape} fields={fields} setFields={setFields} />
      {part === null ? (
        <p className="v2-sub">{t('capacity.fit.ask')}</p>
      ) : (
        <>
          <p className="v2-sub" role="status">
            {t('capacity.fit.count', {
              fits: count('fits'),
              check: count('check'),
              unknown: count('unknown'),
            })}
          </p>
          <DataTable
            rows={lines}
            rowKey={(l) => l.machine.id}
            headed
            columns={fitColumns(t)}
            filters={[]}
            text={(l) => `${l.machine.code} ${l.machine.category ?? ''} ${l.model?.name ?? ''}`}
            words={words(t('capacity.fit.title'))}
          />
        </>
      )}
    </Panel>
  );
}
