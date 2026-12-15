/* eslint-disable i18next/no-literal-string -- keys, tones, tab ids and icon names only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ConsumptionFileReply,
  StockMappingBody,
  StockPreviewReply,
  StockUploadReply,
} from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import * as api from './api.js';
import { asOfIso, cleanMapping, loadable, mappingReady, ROW_TONE, when } from './model.js';
import { useWords } from './words.js';

const FIELDS = ['code', 'name', 'stock', 'unit', 'minQty', 'unitCost'] as const;
const REQUIRED = new Set<string>(['code', 'name', 'stock']);
type Row = StockPreviewReply['rows'][number];

/** Which heading of the plant's own file is the code, the name, the stock (ADR 0090, point 1): never our names. */
function Mapping({
  upload,
  mapping,
  setMapping,
  asOf,
  setAsOf,
}: {
  upload: StockUploadReply;
  mapping: Partial<StockMappingBody>;
  setMapping: (m: Partial<StockMappingBody>) => void;
  asOf: string;
  setAsOf: (v: string) => void;
}) {
  const t = useWords();
  const options = upload.headers.map((h) => ({ key: h, label: h }));
  return (
    <>
      <p className="v2-sub">
        {t('spares.files.read', { file: upload.fileName ?? '', n: upload.rowCount })}
      </p>
      {upload.problem ? <ErrorNotice error={upload.problem} /> : null}
      <div className="v2-crud-actions">
        {FIELDS.map((f) => (
          <SelectField
            key={f}
            label={t(`spares.files.col.${f}`)}
            all={t(REQUIRED.has(f) ? 'spares.files.choose' : 'spares.files.none')}
            value={mapping[f] ?? ''}
            options={options}
            onChange={(v) => setMapping({ ...mapping, [f]: v || undefined })}
          />
        ))}
        <label className="v2-crud-field">
          {t('spares.files.asOf')}
          <input type="datetime-local" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </label>
      </div>
    </>
  );
}

/** What the file will do, row by row, before anything loads; refused rows first with the reason. */
function Preview({ preview }: { preview: StockPreviewReply }) {
  const t = useWords();
  const { counts } = preview;
  const columns: Column<Row>[] = [
    {
      key: 'row',
      label: t('spares.files.row'),
      numeric: true,
      sortBy: (r) => r.row,
      cell: (r) => r.row,
    },
    { key: 'code', label: t('spares.col.code'), sortBy: (r) => r.code, cell: (r) => r.code },
    { key: 'name', label: t('spares.col.spare'), sortBy: (r) => r.name, cell: (r) => r.name },
    {
      key: 'state',
      label: t('spares.col.state'),
      cell: (r) => <KeyPill tone={ROW_TONE[r.state]} text={t(`spares.files.state.${r.state}`)} />,
    },
    { key: 'was', label: t('spares.files.was'), numeric: true, cell: (r) => r.was ?? '—' },
    { key: 'says', label: t('spares.files.says'), numeric: true, cell: (r) => r.stock ?? '—' },
    { key: 'why', label: t('spares.files.why'), cell: (r) => r.problem ?? '' },
  ];
  const chip = (state: Row['state']) => ({
    key: state,
    label: t(`spares.files.chip.${state}`, { n: counts[state] }),
    test: (r: Row) => r.state === state,
  });
  return (
    <DataTable
      rows={preview.rows}
      rowKey={(r) => String(r.row)}
      columns={columns}
      filters={[
        { key: 'all', label: t('spares.chip.all', { n: preview.rows.length }) },
        chip('error'),
        chip('new'),
        chip('changed'),
        chip('same'),
      ]}
      text={(r) => `${r.code} ${r.name}`}
      takeaway={{
        tone: counts.error > 0 ? 'risk' : 'neutral',
        tag: t('spares.files.tag'),
        text: t('spares.files.summary', { ...counts, notIn: preview.notInFile }),
      }}
      words={{
        title: t('spares.files.will'),
        search: t('spares.list.search', { n: preview.rows.length }),
        showing: t('v2p.showing'),
        noResults: t('spares.list.none'),
      }}
    />
  );
}

/** The stock file's steps: what came up, the columns chosen, the check, the load. */
function useStockFile() {
  const client = useQueryClient();
  const [upload, setUpload] = useState<StockUploadReply | null>(null);
  const [mapping, setMapping] = useState<Partial<StockMappingBody>>({});
  const [asOf, setAsOf] = useState('');
  const [preview, setPreview] = useState<StockPreviewReply | null>(null);
  const [loaded, setLoaded] = useState<number | null>(null);
  const reset = () => {
    setUpload(null);
    setPreview(null);
    setMapping({});
  };
  const send = useMutation({
    mutationFn: api.uploadStock,
    onSuccess: (reply) => {
      setUpload(reply);
      setMapping(reply.mapping);
      setPreview(null);
      setLoaded(null);
    },
  });
  const body = () => ({ mapping: cleanMapping(mapping as StockMappingBody), asOf: asOfIso(asOf) });
  const check = useMutation({
    mutationFn: () => api.checkStock(upload?.batchId ?? '', body()),
    onSuccess: setPreview,
  });
  const load = useMutation({
    mutationFn: () => api.loadStock(upload?.batchId ?? '', body()),
    onSuccess: () => {
      setLoaded(preview ? loadable(preview) : 0);
      reset();
      void client.invalidateQueries({ queryKey: api.SPARES_KEY });
    },
  });
  return { upload, mapping, setMapping, asOf, setAsOf, preview, loaded, reset, send, check, load };
}

/** The buttons under the file: Check until the file is checked, then Load the rows that will load. */
function Steps({ f }: { f: ReturnType<typeof useStockFile> }) {
  const t = useWords();
  if (!f.upload) return null;
  return (
    <div className="v2-crud-actions">
      {f.preview ? (
        <Button
          primary
          disabled={f.load.isPending || loadable(f.preview) === 0}
          onClick={() => f.load.mutate()}
        >
          {t('spares.files.load', { n: loadable(f.preview) })}
        </Button>
      ) : (
        <Button
          primary
          disabled={f.check.isPending || !mappingReady(f.mapping)}
          onClick={() => f.check.mutate()}
        >
          {t('spares.files.check')}
        </Button>
      )}
      <Button onClick={f.reset}>{t('spares.files.another')}</Button>
    </div>
  );
}

/** The stock file in: choose, say which column is which, see what it will do, load. */
function StockFile({ stockAsOf }: { stockAsOf: string | null }) {
  const t = useWords();
  const f = useStockFile();
  const failed = f.send.error ?? f.check.error ?? f.load.error;
  const last = stockAsOf
    ? t('spares.files.last', { asOf: when(stockAsOf) })
    : t('spares.files.never');
  return (
    <Panel title={t('spares.files.stock')} sub={`${t('spares.files.stockSub')} ${last}`}>
      {f.loaded !== null ? (
        <Takeaway
          data={{
            tone: 'gain',
            tag: t('spares.tag.ok'),
            text: t('spares.files.loaded', { n: f.loaded }),
          }}
        />
      ) : null}
      {!f.upload ? (
        <label className="v2-crud-field">
          {t('spares.files.pick')}
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            disabled={f.send.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) f.send.mutate(file);
              e.target.value = '';
            }}
          />
        </label>
      ) : (
        <Mapping
          upload={f.upload}
          mapping={f.mapping}
          setMapping={f.setMapping}
          asOf={f.asOf}
          setAsOf={f.setAsOf}
        />
      )}
      {f.preview ? <Preview preview={f.preview} /> : null}
      {failed ? <ErrorNotice error={describeFailure(failed)} /> : null}
      <Steps f={f} />
    </Panel>
  );
}

/** The earlier files: when each was made, its lines, and Download again. */
function fileColumns(
  t: ReturnType<typeof useWords>,
  again: { isPending: boolean; mutate: (f: ConsumptionFileReply) => void },
): Column<ConsumptionFileReply>[] {
  return [
    {
      key: 'made',
      label: t('spares.files.made'),
      sortBy: (f) => f.sentAt,
      cell: (f) => when(f.sentAt),
    },
    {
      key: 'lines',
      label: t('spares.col.lines'),
      numeric: true,
      sortBy: (f) => f.lines,
      cell: (f) => f.lines,
    },
    {
      key: 'get',
      label: '',
      cell: (f) => (
        <Button disabled={again.isPending} onClick={() => again.mutate(f)}>
          {t('spares.files.again')}
        </Button>
      ),
    },
  ];
}

/** The consumption file out: what waits for the stores, a new file of it, the earlier files again. */
function Consumption() {
  const t = useWords();
  const client = useQueryClient();
  const reply = useQuery({ queryKey: api.CONSUMPTION_KEY, queryFn: api.getConsumption });
  const make = useMutation({
    mutationFn: api.makeConsumptionFile,
    onSuccess: () => void client.invalidateQueries({ queryKey: api.SPARES_KEY }),
  });
  const again = useMutation({ mutationFn: api.downloadConsumptionFile });
  const waiting = reply.data?.waiting ?? 0;
  const columns = fileColumns(t, again);
  return (
    <Panel title={t('spares.files.consumption')} sub={t('spares.files.consumptionSub')}>
      <p>{t('spares.files.waiting', { count: waiting })}</p>
      <div className="v2-crud-actions">
        <Button primary disabled={make.isPending || waiting === 0} onClick={() => make.mutate()}>
          {t('spares.files.download')}
        </Button>
      </div>
      {(make.error ?? again.error) ? (
        <ErrorNotice error={describeFailure(make.error ?? again.error)} />
      ) : null}
      {reply.data && reply.data.files.length > 0 ? (
        <DataTable
          rows={reply.data.files}
          rowKey={(f) => f.sentAt}
          columns={columns}
          filters={[]}
          text={(f) => f.fileName}
          initialSort={{ key: 'made', dir: 'desc' }}
          words={{
            title: t('spares.files.earlier'),
            search: '',
            showing: t('v2p.showing'),
            noResults: '',
          }}
        />
      ) : null}
    </Panel>
  );
}

/** SAP files: the stock file in and the consumption file out, the only bridge to SAP (ADR 0090). */
export function FilesTab({ stockAsOf }: { stockAsOf: string | null }) {
  return (
    <>
      <StockFile stockAsOf={stockAsOf} />
      <Consumption />
    </>
  );
}
