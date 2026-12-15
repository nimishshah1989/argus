/* eslint-disable i18next/no-literal-string -- routes, query keys and prop values only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  isSetupDocumentStep,
  isSetupTemplateStep,
  type SetupApply,
  type SetupPreview,
  type SetupTemplateStep,
} from '@uptimo/shared/setup';
import { formatDateTime } from '../../../components/format.js';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import {
  applySetupBatch,
  downloadSetupTemplate,
  getSetup,
  getSetupDocument,
  previewSetupFile,
  readSetupDocument,
} from './api.js';
import { READ_POLL_MS, READ_WAIT_MS, setupLead, stepCards, type StepCard } from './model.js';
import { PreviewPanel } from './Preview.js';
import './setup.css';

/** What the card's upload is doing; `refused` and `loaded` stay until the next file is chosen. */
type Upload =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'reading' }
  | { phase: 'refused'; message: string }
  | { phase: 'preview'; preview: SetupPreview; busy: boolean; dropped?: number }
  | { phase: 'loaded'; result: SetupApply };

function useUpload(step: SetupTemplateStep) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [upload, setUpload] = useState<Upload>({ phase: 'idle' });
  const refused = (error: unknown, fallback: string): Upload => ({
    phase: 'refused',
    message: error instanceof Error && error.message ? error.message : fallback,
  });
  async function check(file: File | undefined): Promise<void> {
    if (!file) return;
    setUpload({ phase: 'checking' });
    try {
      setUpload({ phase: 'preview', preview: await previewSetupFile(step, file), busy: false });
    } catch (error) {
      setUpload(refused(error, t('setup.failed')));
    }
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
  return { upload, check, read, load, reset: () => setUpload({ phase: 'idle' }) };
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
  upload: Upload;
  onLoad: (preview: SetupPreview) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { upload } = p;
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
function TemplateActions(p: { step: SetupTemplateStep; name: string; documents: boolean }) {
  const { step, name } = p;
  const { t } = useTranslation();
  const { upload, check, read, load, reset } = useUpload(step);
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
      <UploadState upload={upload} onLoad={(preview) => void load(preview)} onCancel={reset} />
    </>
  );
}

/** What the plant holds for this step: a pill a person can scan down the page. */
function StatusPill({ card }: { card: StepCard }) {
  const { t } = useTranslation();
  if (!card.template) return <KeyPill text={t('setup.status.link')} tone="neutral" />;
  return card.count ? (
    <KeyPill text={t('setup.status.count', { n: card.count })} tone="gain" icon="check" />
  ) : (
    <KeyPill text={t('setup.status.none')} tone="neutral" />
  );
}

function Step({ card, documents }: { card: StepCard; documents: boolean }) {
  const { t } = useTranslation();
  const name = t(`setup.step.${card.step}`);
  return (
    <li>
      <section className="v2-card v2-pad v2-setup-step" aria-label={name}>
        <div className="v2-card-head">
          <h3 className="v2-h3">
            {card.n}. {name}
          </h3>
          <div className="v2-row v2-gap-12">
            <StatusPill card={card} />
            <Link
              to={card.href}
              className="v2-link"
              aria-label={t('setup.open.for', { step: name })}
            >
              {t('setup.open')}
            </Link>
          </div>
        </div>
        <p className="v2-crud-hint">
          {t(`setup.step.${card.step}.sub`)}
          {card.lastLoadedAt
            ? ` ${t('setup.lastLoaded', { when: formatDateTime(card.lastLoadedAt) })}`
            : ''}
        </p>
        {isSetupTemplateStep(card.step) ? (
          <TemplateActions step={card.step} name={name} documents={documents} />
        ) : null}
      </section>
    </li>
  );
}

/** Whether a PDF can be read into a list here, and what is missing when it cannot (ADR 0136). */
function Documents({ reading }: { reading: { available: boolean; reason: string | null } }) {
  const { t } = useTranslation();
  const name = t('setup.read.title');
  return (
    <section className="v2-card v2-pad v2-setup-step" aria-label={name}>
      <div className="v2-card-head">
        <h3 className="v2-h3">{name}</h3>
        <KeyPill
          text={t(reading.available ? 'setup.read.on' : 'setup.read.off')}
          tone={reading.available ? 'gain' : 'neutral'}
        />
      </div>
      <p className="v2-crud-hint">{t('setup.read.sub')}</p>
      {reading.reason ? <p className="v2-crud-hint">{reading.reason}</p> : null}
    </section>
  );
}

/** Company setup (S70, ADR 0135): the steps a plant is loaded by, each with its template, its upload and its count. */
export function SetupView() {
  const { t } = useTranslation();
  const progress = useQuery({ queryKey: ['setup'], queryFn: getSetup });
  if (progress.isError) return <ErrorState onRetry={() => void progress.refetch()} />;
  if (!progress.data) return <Skeleton blocks={4} />;
  const cards = stepCards(progress.data);
  const lead = setupLead(cards);
  const text = lead.next
    ? t('setup.lead', { ...lead, next: t(`setup.step.${lead.next}`) })
    : t('setup.lead.done', { total: lead.total });
  return (
    <div className="v2-crud">
      <h2 className="v2-h2">{t('setup.title')}</h2>
      <Takeaway data={{ text, tone: 'neutral', tag: t('setup.tag') }} />
      <ol className="v2-setup-list">
        {cards.map((card) => (
          <Step key={card.step} card={card} documents={progress.data.documents.available} />
        ))}
      </ol>
      <Documents reading={progress.data.documents} />
    </div>
  );
}
