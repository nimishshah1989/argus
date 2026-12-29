/* eslint-disable i18next/no-literal-string -- prop values only; every visible word goes through t() */
import { useId, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  SETUP_SAMPLES,
  SETUP_TEMPLATES,
  isSetupDocumentStep,
  type SetupApply,
  type SetupColumn,
  type SetupPreview,
  type SetupTemplateStep,
} from '@uptimo/shared/setup';
import { SETUP_LISTS, SETUP_PER_MACHINE } from '@uptimo/shared/setup-lists';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import {
  applySetupBatch,
  downloadSetupTemplate,
  getSetupDocument,
  previewSetupFile,
  readSetupDocument,
} from './api.js';
import { READ_POLL_MS, READ_WAIT_MS } from './model.js';
import { PreviewPanel } from './Preview.js';
import { Handout } from './Handout.js';
import { ColumnsPanel } from './Columns.js';
import {
  isTemplate,
  keysByPlace,
  proposeColumns,
  rememberLayout,
  rememberedLayout,
  type FileColumn,
} from './column-match.js';
import { readHead } from './read-head.js';
import './setup.css';

/**
 * Download template, Upload and the row-by-row preview of one list (ADR 0135, 0345). Company setup shows it on each
 * step's card; the list's own page (PM plans, PM setup, Machines) shows it above the list, so a file is loaded where
 * its rows are kept. One path: the same template, preview and Load everywhere.
 */

/** What the card's upload is doing; `refused` and `loaded` stay until the next file is chosen. */
type Upload =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'reading' }
  | { phase: 'refused'; message: string }
  | { phase: 'columns'; file: File; rows: number; columns: FileColumn[] }
  | { phase: 'preview'; preview: SetupPreview; busy: boolean; dropped?: number }
  | { phase: 'loaded'; result: SetupApply };

const refused = (error: unknown, fallback: string): Upload => ({
  phase: 'refused',
  message: error instanceof Error && error.message ? error.message : fallback,
});

/**
 * A filled template goes straight to the row-by-row preview (null here). A company's own file first shows its columns
 * and what each is read as (ADR 0342), proposed from the layout confirmed before on this computer for this plant's
 * address, else by the rules. A file the browser cannot read goes up as it is, and the server says why.
 */
async function ownColumns(step: SetupTemplateStep, file: File): Promise<Upload | null> {
  const head = await readHead(file);
  if (!head || isTemplate(step, head)) return null;
  const columns = proposeColumns(step, head, rememberedLayout(window.location.host, step));
  return { phase: 'columns', file, rows: head.rows, columns };
}

function useUpload(step: SetupTemplateStep) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [upload, setUpload] = useState<Upload>({ phase: 'idle' });
  async function preview(file: File, columns?: readonly (string | null)[]): Promise<void> {
    setUpload({ phase: 'checking' });
    try {
      const found = await previewSetupFile(step, file, columns);
      setUpload({ phase: 'preview', preview: found, busy: false });
    } catch (error) {
      setUpload(refused(error, t('setup.failed')));
    }
  }
  async function check(file: File | undefined): Promise<void> {
    if (!file) return;
    setUpload({ phase: 'checking' });
    const columns = await ownColumns(step, file);
    if (columns) setUpload(columns);
    else await preview(file);
  }
  function checkColumns(file: File, columns: FileColumn[]): Promise<void> {
    rememberLayout(window.location.host, step, columns);
    return preview(file, keysByPlace(columns));
  }
  /** A PDF is read in the background: the screen asks until the rows are there, then shows them like a file's. */
  async function read(file: File | undefined): Promise<void> {
    if (!file) return;
    setUpload({ phase: 'reading' });
    try {
      const { documentId } = await readSetupDocument(step, file);
      const until = Date.now() + READ_WAIT_MS;
      while (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, READ_POLL_MS));
        const found = await getSetupDocument(documentId);
        if (found.status === 'reading') continue;
        setUpload(
          found.preview
            ? { phase: 'preview', preview: found.preview, busy: false, dropped: found.dropped }
            : { phase: 'refused', message: found.problem ?? t('setup.read.failed') },
        );
        return;
      }
      setUpload({ phase: 'refused', message: t('setup.read.late') });
    } catch (error) {
      setUpload(refused(error, t('setup.read.failed')));
    }
  }
  async function load(preview: SetupPreview): Promise<void> {
    setUpload({ phase: 'preview', preview, busy: true });
    try {
      const result = await applySetupBatch(preview.batchId);
      // A load can change any list the app shows (machines, people, plans, words): all of them are read again.
      await client.invalidateQueries();
      setUpload({ phase: 'loaded', result });
    } catch (error) {
      setUpload(refused(error, t('setup.loadFailed')));
    }
  }
  return { upload, check, checkColumns, read, load, reset: () => setUpload({ phase: 'idle' }) };
}

/**
 * The file picker drawn as the kit's own button, on the line of the other buttons: the browser's file box stays in the
 * page for keyboards, screen readers and tests, but is never drawn. It is emptied once a file is picked, so the same
 * file can be chosen again after a fix; the picked file's name shows beside it.
 */
function FileBox(p: {
  label: string;
  name: string;
  accept: string;
  disabled: boolean;
  onPick: (file: File | undefined) => void;
}) {
  const [picked, setPicked] = useState('');
  return (
    <span className="v2-setup-file">
      <label className={tierClass('ghost')} aria-disabled={p.disabled || undefined}>
        {p.label}
        <input
          className="v2-sr"
          type="file"
          aria-label={p.name}
          accept={p.accept}
          disabled={p.disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            setPicked(file?.name ?? '');
            p.onPick(file);
          }}
        />
      </label>
      {picked ? <span className="v2-crud-hint">{picked}</span> : null}
    </span>
  );
}

/** What the last file did: being checked or read, refused, shown for loading, or loaded. */
function UploadState(p: {
  step: SetupTemplateStep;
  upload: Upload;
  onColumns: (file: File, columns: FileColumn[]) => void;
  onLoad: (preview: SetupPreview) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { upload } = p;
  if (upload.phase === 'columns')
    return (
      <ColumnsPanel
        step={p.step}
        fileName={upload.file.name}
        rows={upload.rows}
        columns={upload.columns}
        onCheck={(columns) => p.onColumns(upload.file, columns)}
        onCancel={p.onCancel}
      />
    );
  if (upload.phase === 'checking') return <p role="status">{t('setup.checking')}</p>;
  if (upload.phase === 'reading') return <p role="status">{t('setup.read.reading')}</p>;
  if (upload.phase === 'refused')
    return (
      <Notice tone="loss" title={t('setup.refused')}>
        {upload.message}
      </Notice>
    );
  if (upload.phase === 'preview')
    return (
      <PreviewPanel
        preview={upload.preview}
        dropped={upload.dropped}
        busy={upload.busy}
        onLoad={() => p.onLoad(upload.preview)}
        onCancel={p.onCancel}
      />
    );
  if (upload.phase === 'loaded')
    return (
      <>
        <p role="status" className="v2-crud-hint">
          {t('setup.loaded', upload.result.counts)}
        </p>
        {upload.result.handout?.length ? <Handout rows={upload.result.handout} /> : null}
      </>
    );
  return null;
}

/** Download template and the file boxes of one list, then whatever the last file did. `lead` goes first on the line. */
export function TemplateActions(p: {
  step: SetupTemplateStep;
  name: string;
  documents: boolean;
  lead?: ReactNode;
  /** Drawn between the buttons and the last file's result: the template's columns on a list's panel. */
  children?: ReactNode;
}) {
  const { step, name } = p;
  const { t } = useTranslation();
  const { upload, check, checkColumns, read, load, reset } = useUpload(step);
  const [failed, setFailed] = useState(false);
  const busy = upload.phase === 'checking' || upload.phase === 'reading';
  return (
    <>
      <div className="v2-setup-actions">
        {p.lead}
        <Button onClick={() => void downloadSetupTemplate(step).then((ok) => setFailed(!ok))}>
          {t('setup.template')}
        </Button>
        <FileBox
          label={t('setup.upload')}
          name={t('setup.upload.for', { step: name })}
          accept=".xlsx,.csv"
          disabled={busy}
          onPick={(file) => void check(file)}
        />
        {p.documents && isSetupDocumentStep(step) ? (
          <FileBox
            label={t('setup.read')}
            name={t('setup.read.for', { step: name })}
            accept=".pdf,application/pdf"
            disabled={busy}
            onPick={(file) => void read(file)}
          />
        ) : null}
      </div>
      {failed ? <Notice tone="loss" title={t('setup.template.failed')} /> : null}
      {p.children}
      <UploadState
        step={step}
        upload={upload}
        onColumns={(file, columns) => void checkColumns(file, columns)}
        onLoad={(preview) => void load(preview)}
        onCancel={reset}
      />
    </>
  );
}

/** The columns a downloaded file gives a dropdown, and those it fills and locks (ADR 0346), by their headings. */
function filled(step: SetupTemplateStep): { lists: string; locked: string } {
  const columns = SETUP_TEMPLATES[step];
  const locked = SETUP_PER_MACHINE[step]?.locked ?? [];
  const named = (test: (c: SetupColumn) => boolean) =>
    columns
      .filter(test)
      .map((c) => c.header)
      .join(', ');
  return {
    lists: named(
      (c) => !locked.includes(c.key) && Boolean(c.choices || SETUP_LISTS[step]?.[c.key]),
    ),
    locked: named((c) => locked.includes(c.key)),
  };
}

/** More columns than a phone or a narrow panel shows at once: the hint says the table scrolls. */
const WIDE = 8;

type Sample = { n: number; values: Readonly<Record<string, string>> };

/** The template's columns and its two sample rows (S83), drawn as the kit's own table, so a person sees a filled file. */
export function TemplateLook({ step }: { step: SetupTemplateStep }) {
  const { t } = useTranslation();
  const { lists, locked } = filled(step);
  const columns: Column<Sample>[] = SETUP_TEMPLATES[step].map((c) => ({
    key: c.key,
    label: c.required ? `${c.header} *` : c.header,
    cell: (row) => row.values[c.key] ?? '',
  }));
  const rows = SETUP_SAMPLES[step].map((values, n) => ({ n, values }));
  const title = t('setup.panel.sample');
  return (
    <>
      <p className="v2-crud-hint">
        {[
          t('setup.panel.columns'),
          lists ? t('setup.panel.lists', { columns: lists }) : '',
          locked ? t('setup.panel.locked', { columns: locked }) : '',
          columns.length > WIDE ? t('setup.panel.wide', { n: columns.length }) : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
      <DataTable
        rows={rows}
        rowKey={(row) => String(row.n)}
        columns={columns}
        filters={[]}
        text={() => ''}
        words={{ title, search: title, showing: '', noResults: '' }}
        headed
      />
    </>
  );
}

/**
 * The actions of a list (S83): Add one and "Upload from Excel". The upload part (Download template, Upload, the
 * template's columns with two sample rows, the preview of a chosen file) opens on that button and starts closed
 * on every list, empty or not (29 Dec: Services opened on arrival with "Hide upload" showing). Closed, it stays mounted, so a chosen file is
 * not lost. A login that may not load files (company setup's routes are the admin's, `people.manage`) sees only Add.
 */
export function UploadPanel({
  step,
  add,
  named = false,
}: {
  step: SetupTemplateStep;
  /** A page with two panels names the list on each button ("Upload PM types from Excel"). */
  named?: boolean;
  /** The list's own Add: its label and what opens its form. Absent where the list adds elsewhere. */
  add?: { label: string; open: () => void } | null;
}) {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const role = me.data?.user.role;
  const admin = Boolean(role && holds(role, 'people.manage'));
  const [opened, setOpened] = useState<boolean | null>(null);
  const body = useId();
  const addButton = add ? (
    <Button tier="primary" onClick={add.open}>
      {add.label}
    </Button>
  ) : null;
  if (!admin) return addButton;
  const name = t(`setup.step.${step}`);
  const open = opened ?? false;
  return (
    <section
      className="v2-setup-step v2-setup-panel"
      aria-label={t('setup.panel.for', { step: name })}
    >
      <div className="v2-setup-actions">
        {addButton}
        <button
          type="button"
          className={tierClass('ghost')}
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpened(!open)}
        >
          {open
            ? t('setup.panel.close')
            : named
              ? t('setup.panel.openNamed', { step: name })
              : t('setup.panel.open')}
        </button>
      </div>
      <div id={body} className="v2-setup-fold" hidden={!open}>
        <Panel title={t('setup.panel.open')}>
          <TemplateActions step={step} name={name} documents={false}>
            <TemplateLook step={step} />
          </TemplateActions>
        </Panel>
      </div>
    </section>
  );
}
