/* eslint-disable i18next/no-literal-string -- routes, query keys and prop values only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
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
import { applySetupBatch, downloadSetupTemplate, getSetup, previewSetupFile } from './api.js';
import { setupLead, stepCards, type StepCard } from './model.js';
import { PreviewPanel } from './Preview.js';
import './setup.css';

/** What the card's upload is doing; `refused` and `loaded` stay until the next file is chosen. */
type Upload =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'refused'; message: string }
  | { phase: 'preview'; preview: SetupPreview; busy: boolean }
  | { phase: 'loaded'; result: SetupApply };

/** The lists a load changes are read again by every screen that shows them. */
const STALE = ['setup', 'machines', 'segments', 'groups', 'shifts', 'people', 'config'];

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
  async function load(preview: SetupPreview): Promise<void> {
    setUpload({ phase: 'preview', preview, busy: true });
    try {
      const result = await applySetupBatch(preview.batchId);
      await client.invalidateQueries({ predicate: (q) => STALE.includes(String(q.queryKey[0])) });
      setUpload({ phase: 'loaded', result });
    } catch (error) {
      setUpload(refused(error, t('setup.loadFailed')));
    }
  }
  return { upload, check, load, reset: () => setUpload({ phase: 'idle' }) };
}

/** Download template and the file box of one list, then whatever the last file did. */
function TemplateActions({ step, name }: { step: SetupTemplateStep; name: string }) {
  const { t } = useTranslation();
  const { upload, check, load, reset } = useUpload(step);
  const [failed, setFailed] = useState(false);
  // A new key empties the file box, so the same file can be chosen again after a fix.
  const [box, setBox] = useState(0);
  const again = () => {
    reset();
    setBox((n) => n + 1);
  };
  return (
    <>
      <div className="v2-setup-actions">
        <Button onClick={() => void downloadSetupTemplate(step).then((ok) => setFailed(!ok))}>
          {t('setup.template')}
        </Button>
        <label className="v2-crud-field">
          {t('setup.upload')}
          <input
            key={box}
            type="file"
            aria-label={t('setup.upload.for', { step: name })}
            accept=".xlsx,.csv"
            disabled={upload.phase === 'checking'}
            onChange={(e) => void check(e.target.files?.[0])}
          />
        </label>
      </div>
      {failed ? <Notice tone="loss" title={t('setup.template.failed')} /> : null}
      {upload.phase === 'checking' ? <p role="status">{t('setup.checking')}</p> : null}
      {upload.phase === 'refused' ? (
        <Notice tone="loss" title={t('setup.refused')}>
          {upload.message}
        </Notice>
      ) : null}
      {upload.phase === 'preview' ? (
        <PreviewPanel
          preview={upload.preview}
          busy={upload.busy}
          onLoad={() => void load(upload.preview).then(() => setBox((n) => n + 1))}
          onCancel={again}
        />
      ) : null}
      {upload.phase === 'loaded' ? (
        <p role="status" className="v2-crud-hint">
          {t('setup.loaded', upload.result.counts)}
        </p>
      ) : null}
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

function Step({ card }: { card: StepCard }) {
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
        {isSetupTemplateStep(card.step) ? <TemplateActions step={card.step} name={name} /> : null}
      </section>
    </li>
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
          <Step key={card.step} card={card} />
        ))}
      </ol>
    </div>
  );
}
