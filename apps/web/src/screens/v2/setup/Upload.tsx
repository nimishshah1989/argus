/* eslint-disable i18next/no-literal-string -- prop values only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  SETUP_TEMPLATES,
  isSetupDocumentStep,
  type SetupApply,
  type SetupPreview,
  type SetupTemplateStep,
} from '@uptimo/shared/setup';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import {
  applySetupBatch,
  downloadSetupTemplate,
  getSetupDocument,
  previewSetupFile,
  readSetupDocument,
} from './api.js';
import { READ_POLL_MS, READ_WAIT_MS } from './model.js';
import { PreviewPanel } from './Preview.js';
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

/** A file box that is emptied as soon as a file is picked, so the same file can be chosen again after a fix. */
function FileBox(p: {
  label: string;
  name: string;
  accept: string;
  disabled: boolean;
  onPick: (file: File | undefined) => void;
}) {
  return (
    <label className="v2-crud-field">
      {p.label}
      <input
        type="file"
        aria-label={p.name}
        accept={p.accept}
        disabled={p.disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          p.onPick(file);
        }}
      />
    </label>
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
      <p role="status" className="v2-crud-hint">
        {t('setup.loaded', upload.result.counts)}
      </p>
    );
  return null;
}

/** Download template and the file boxes of one list, then whatever the last file did. */
export function TemplateActions(p: { step: SetupTemplateStep; name: string; documents: boolean }) {
  const { step, name } = p;
  const { t } = useTranslation();
  const { upload, check, checkColumns, read, load, reset } = useUpload(step);
  const [failed, setFailed] = useState(false);
  const busy = upload.phase === 'checking' || upload.phase === 'reading';
  return (
    <>
      <div className="v2-setup-actions">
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

/**
 * The upload panel above a list (S83): the template's columns on screen, then Download template and Upload. Shown only
 * to a login that may load files (company setup's routes are the admin's, `people.manage`).
 */
export function UploadPanel({ step }: { step: SetupTemplateStep }) {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const role = me.data?.user.role;
  if (!role || !holds(role, 'people.manage')) return null;
  const name = t(`setup.step.${step}`);
  const columns = SETUP_TEMPLATES[step].map((c) => (c.required ? `${c.header} *` : c.header));
  return (
    <section
      className="v2-card v2-pad v2-setup-step"
      aria-label={t('setup.panel.for', { step: name })}
    >
      <h3 className="v2-h3">{t('setup.panel.title')}</h3>
      <p className="v2-crud-hint">{t(`setup.step.${step}.sub`)}</p>
      <p className="v2-crud-hint">{t('setup.panel.columns', { columns: columns.join(', ') })}</p>
      <TemplateActions step={step} name={name} documents={false} />
    </section>
  );
}
