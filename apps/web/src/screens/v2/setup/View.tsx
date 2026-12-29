/* eslint-disable i18next/no-literal-string -- routes, query keys and prop values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { isSetupTemplateStep } from '@uptimo/shared/setup';
import { formatDateTime } from '../../../components/format.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { getSetup } from './api.js';
import { setupLead, stepCards, type StepCard } from './model.js';
import { TemplateActions } from './Upload.js';
import './setup.css';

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
