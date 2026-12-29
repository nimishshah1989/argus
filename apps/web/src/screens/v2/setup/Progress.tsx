/* eslint-disable i18next/no-literal-string -- icon names and prop values only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useNavigate } from 'react-router-dom';
import type {
  SetupListProgress,
  SetupTargets,
  SetupWorkbookProgress,
} from '@uptimo/shared/setup-workbook';
import { isSetupTemplateStep, type SetupProgress } from '@uptimo/shared/setup';
import { formatDateTime } from '../../../components/format.js';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { MoreToggle } from '../../../ui/v2/more-toggle.js';
import { RowOpenButton } from '../../../ui/v2/paged-table.js';
import { getMe } from '../../../api.js';
import { stepCards, type StepCard } from './model.js';
import { openPath } from './open-list.js';
import { barTone, biggestGaps, progressGroups, rowsToFix } from './progress-model.js';
import { TemplateActions } from './Upload.js';
import { saveTargets } from './workbook-api.js';
import { WorkbookButtons } from './Workbook.js';

/** A list's share as a bar; the number beside it is the figure, the bar only shows it. */
function Bar({ percent, tone }: { percent: number; tone: 'good' | 'part' | 'none' }) {
  return (
    <span className="v2-setup-track" aria-hidden="true">
      <span className={`v2-setup-fill v2-setup-fill-${tone}`} style={{ width: `${percent}%` }} />
    </span>
  );
}

/** The ring and the lead (S89): how far the company is, what blocks go-live, and the workbook's buttons. */
export function ProgressHero(p: {
  progress: SetupWorkbookProgress;
  busy: boolean;
  onPick: (file: File) => void;
}) {
  const { t } = useTranslation();
  const { progress } = p;
  const gaps = biggestGaps(progress).map(
    (l) => `${t(`setup.step.${l.step}`)}${l.percent === null ? '' : ` (${l.percent}%)`}`,
  );
  const fix = rowsToFix(progress);
  return (
    <section className="v2-card v2-pad v2-setup-hero" aria-label={t('setup.title')}>
      <div
        className="v2-setup-ring"
        role="img"
        aria-label={t('setupBook.percentAria', { n: progress.percent })}
        style={{ ['--setup-done' as string]: `${progress.percent}%` }}
      >
        <span>{progress.percent}%</span>
      </div>
      <div className="v2-setup-lead">
        <b>{t(progress.ready ? 'setupBook.ready' : 'setupBook.notReady')}</b>
        {progress.targets?.machines == null || progress.targets.people == null ? (
          <p className="v2-crud-hint">{t('setupBook.needTotals')}</p>
        ) : null}
        <p className="v2-crud-hint">
          {[
            gaps.length ? t('setupBook.gaps', { lists: gaps.join(', ') }) : '',
            fix ? t('setupBook.toFix', { count: fix }) : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      </div>
      <WorkbookButtons busy={p.busy} onPick={p.onPick} />
    </section>
  );
}

function doneText(line: SetupListProgress, t: TFunction): string {
  if (line.state === 'not-kept') return t('setupBook.notKept');
  const count = line.total === null ? String(line.done) : t('setupBook.of', line);
  return line.percent === null || line.total === null ? count : `${count} · ${line.percent}%`;
}

function leftText(line: SetupListProgress, t: TFunction): ReactNode {
  const left =
    line.state === 'not-kept'
      ? t('setupBook.notKept.left')
      : line.missing || t('setupBook.nothing');
  return line.toFix ? (
    <>
      {left} ·{' '}
      <span className="v2-setup-bad">{t('setupBook.rowsToFix', { count: line.toFix })}</span>
    </>
  ) : (
    left
  );
}

function ListRow({ line }: { line: SetupListProgress }) {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const name = t(`setup.step.${line.step}`);
  const sub =
    line.step === 'pm-plans'
      ? t('setupBook.pmSub')
      : line.total !== null && (line.step === 'machines' || line.step === 'people')
        ? t('setupBook.youSaid', { n: line.total })
        : '';
  return (
    <tr>
      <th scope="row">
        {name}
        {sub ? <span className="v2-crud-hint v2-setup-sub">{sub}</span> : null}
      </th>
      <td>
        <Bar percent={line.state === 'not-kept' ? 100 : (line.percent ?? 0)} tone={barTone(line)} />
      </td>
      <td>{doneText(line, t)}</td>
      <td>{leftText(line, t)}</td>
      <td className="v2-row-action">
        <RowOpenButton
          word={t('setupBook.open')}
          name={name}
          onOpen={() => void navigate(openPath(line.step, role))}
        />
      </td>
    </tr>
  );
}

/** What the company holds for a list: the count saved, or "Not started", and when a file last loaded into it. */
function ListStatus({ card }: { card: StepCard }) {
  const { t } = useTranslation();
  return (
    <div className="v2-setup-alone-name">
      <h4>{t(`setup.step.${card.step}`)}</h4>
      {card.count ? (
        <KeyPill text={t('setup.status.count', { n: card.count })} tone="gain" icon="check" />
      ) : (
        <KeyPill text={t('setup.status.none')} tone="neutral" />
      )}
      {card.lastLoadedAt ? (
        <span className="v2-crud-hint">
          {t('setup.lastLoaded', { when: formatDateTime(card.lastLoadedAt) })}
        </span>
      ) : null}
    </div>
  );
}

/** Each list's own template, upload and document reading (S70's actions), folded away under the table. */
export function OneList({ setup }: { setup: SetupProgress }) {
  const { t } = useTranslation();
  return (
    <MoreToggle label={t('setupBook.alone')}>
      <div className="v2-card v2-pad v2-setup-alone">
        {stepCards(setup).map((card) =>
          isSetupTemplateStep(card.step) ? (
            <section key={card.step} aria-label={t(`setup.step.${card.step}`)}>
              <ListStatus card={card} />
              <TemplateActions
                step={card.step}
                name={t(`setup.step.${card.step}`)}
                documents={setup.documents.available}
              />
            </section>
          ) : null,
        )}
      </div>
    </MoreToggle>
  );
}

const toNumber = (text: string): number | null =>
  /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
const shown = (n: number | null | undefined): string => (n == null ? '' : String(n));

/** The two totals as typed; Save writes them and keeps the lists the company said it does not keep. */
function TargetsForm({ targets }: { targets: SetupTargets | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [machines, setMachines] = useState(shown(targets?.machines));
  const [people, setPeople] = useState(shown(targets?.people));
  const [saved, setSaved] = useState(false);
  const save = async () => {
    const notKept = targets?.notKept ?? [];
    await saveTargets({ machines: toNumber(machines), people: toNumber(people), notKept });
    setSaved(true);
    await queryClient.invalidateQueries({ queryKey: ['setup'] });
  };
  return (
    <div className="v2-setup-actions v2-setup-targets">
      <label className="v2-crud-field">
        {t('setupBook.company.machines')}
        <input inputMode="numeric" value={machines} onChange={(e) => setMachines(e.target.value)} />
      </label>
      <label className="v2-crud-field">
        {t('setupBook.company.people')}
        <input inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value)} />
      </label>
      <Button onClick={() => void save()}>{t('setupBook.company.save')}</Button>
      {saved ? <span className="v2-crud-hint">{t('setupBook.company.saved')}</span> : null}
    </div>
  );
}

/** "Your company": the two totals the percentages count against, typed here or on the workbook's own tab. */
function CompanyRow({ progress }: { progress: SetupWorkbookProgress }) {
  const { t } = useTranslation();
  const targets = progress.targets;
  const answered = targets?.machines != null && targets.people != null;
  return (
    <tr>
      <th scope="row">
        {t('setupBook.company')}
        <span className="v2-crud-hint v2-setup-sub">{t('setupBook.company.sub')}</span>
      </th>
      <td>
        <Bar percent={answered ? 100 : 0} tone={answered ? 'good' : 'none'} />
      </td>
      <td>{t(answered ? 'setupBook.company.answered' : 'setupBook.company.notYet')}</td>
      <td colSpan={2}>
        {answered ? t('setupBook.nothing') : t('setupBook.company.ask')}
        <TargetsForm key={`${targets?.machines}-${targets?.people}`} targets={targets} />
      </td>
    </tr>
  );
}

/** The "profile complete" table (S89, ADR 0361): must-have lists first, then the good-to-have ones. */
export function ProgressTable({ progress }: { progress: SetupWorkbookProgress }) {
  const { t } = useTranslation();
  const { must, nice } = progressGroups(progress);
  const section = (label: string) => (
    <tr className="v2-setup-section">
      <th scope="rowgroup" colSpan={5}>
        {label}
      </th>
    </tr>
  );
  return (
    <section className="v2-card v2-setup-progress" aria-label={t('setupBook.table')}>
      <table className="v2-table">
        <thead>
          <tr>
            <th scope="col">{t('setupBook.col.list')}</th>
            <th scope="col" className="v2-setup-barcol">
              {t('setupBook.col.progress')}
            </th>
            <th scope="col">{t('setupBook.col.done')}</th>
            <th scope="col">{t('setupBook.col.left')}</th>
            <th scope="col">
              <span className="v2-sr">{t('setupBook.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {section(t('setupBook.must'))}
          <CompanyRow progress={progress} />
          {must.map((line) => (
            <ListRow key={line.step} line={line} />
          ))}
          {section(t('setupBook.nice'))}
          {nice.map((line) => (
            <ListRow key={line.step} line={line} />
          ))}
        </tbody>
      </table>
    </section>
  );
}
