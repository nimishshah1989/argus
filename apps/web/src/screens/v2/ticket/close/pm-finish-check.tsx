import { useTranslation } from 'react-i18next';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import type { PmDraft } from '../../../../components/pmDraft.js';
import { Field, ScreenFooter } from '../../../../ui/v2/close-kit.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { pmReadingText, pmTickText } from '../../pm-points.js';
import { CloseHead } from './CloseHead.js';
import type { Draft } from './pm-close-parts.js';

/** The unticked points (a risk) with the note each has, and the empty readings (a warning), by the form's words. */
function Gaps(props: {
  undone: PmChecklistItem[];
  emptyReadings: PmChecklistItem[];
  total: number;
  notes: Record<string, string>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {props.undone.length > 0 ? (
        <Notice
          tone="risk"
          title={t('pm.finish.undone', { n: props.undone.length, total: props.total })}
        >
          <ul className="v2-pm-gaps">
            {props.undone.map((item) => (
              <li key={item.id}>
                {pmTickText(item)}
                {props.notes[item.id]?.trim()
                  ? ` (${t('pm.finish.noteIsReason', { note: props.notes[item.id]!.trim() })})`
                  : null}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {props.emptyReadings.length > 0 ? (
        <Notice tone="plan" title={t('pm.finish.emptyReadings', { n: props.emptyReadings.length })}>
          <ul className="v2-pm-gaps">
            {props.emptyReadings.map((item) => (
              <li key={item.id}>{pmReadingText(item)}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </>
  );
}

/** The one reason box: required while some unticked point has no note of its own. */
function ReasonField(props: { label: string; required: boolean; draft: PmDraft; onChange: Draft }) {
  const { t } = useTranslation();
  return (
    <Field id="pm-undone-reason" label={props.label}>
      <textarea
        id="pm-undone-reason"
        rows={3}
        maxLength={1000}
        required={props.required}
        placeholder={t('pm.finish.reasonPlaceholder')}
        value={props.draft.undoneReason}
        onChange={(event) =>
          props.onChange((current) => ({ ...current, undoneReason: event.target.value }))
        }
      />
    </Field>
  );
}

/** The line under the buttons, by the gravest gap: unticked points, empty readings, else unanswered requests. */
const footerHint = (undone: boolean, empty: boolean): string =>
  undone ? 'pm.finish.hintReason' : empty ? 'pm.finish.hint' : 'pmreq.finish.hint';

/**
 * The step Finish opens when the report has gaps (ADR 0276): the points left unticked and the readings left empty,
 * listed by the form's words. An unticked point needs a reason before the report is filed: its own note counts, so the
 * one reason box is required only while some unticked point has no note (one reason should not have to explain
 * every point). Empty readings are a warning only. Back returns to the form as it was; nothing is lost, the draft is saved.
 */
export function FinishCheck(props: {
  undone: PmChecklistItem[];
  emptyReadings: PmChecklistItem[];
  total: number;
  /** Production's requests on this PM with no answer yet: a warning, never a stop (ADR 0316). */
  waiting?: number;
  draft: PmDraft;
  onChange: Draft;
  pending: boolean;
  error: string | null;
  onBack: () => void;
  onFinish: () => void;
}) {
  const { t } = useTranslation();
  const unexplained = props.undone.filter((item) => !props.draft.notes[item.id]?.trim());
  const hasUndone = props.undone.length > 0;
  const needsReason = unexplained.length > 0;
  const ready = !props.pending && (!needsReason || props.draft.undoneReason.trim() !== '');
  const label =
    unexplained.length === props.undone.length
      ? t('pm.finish.reason')
      : t('pm.finish.reasonOthers');
  return (
    <div className="flex flex-col gap-4">
      <CloseHead title={t('pm.finish.title')} onBack={props.onBack} />
      <Gaps
        undone={props.undone}
        emptyReadings={props.emptyReadings}
        total={props.total}
        notes={props.draft.notes}
      />
      {props.waiting ? (
        <Notice tone="plan" title={t('pmreq.finish.waiting', { n: props.waiting })}>
          {t('pmreq.finish.waitingHint')}
        </Notice>
      ) : null}
      {hasUndone ? (
        <ReasonField
          label={needsReason ? label : t('pm.finish.reasonOptional')}
          required={needsReason}
          draft={props.draft}
          onChange={props.onChange}
        />
      ) : null}
      {props.error ? <Notice tone="loss" title={props.error} /> : null}
      <ScreenFooter hint={t(footerHint(hasUndone, props.emptyReadings.length > 0))}>
        <button type="button" className="v2-btn v2-btn-secondary" onClick={props.onBack}>
          {t('pm.finish.back')}
        </button>
        <button
          type="button"
          className="v2-btn v2-btn-primary"
          disabled={!ready}
          onClick={props.onFinish}
        >
          {props.pending ? t('common.saving') : t('pm.finish.anyway')}
        </button>
      </ScreenFooter>
    </div>
  );
}
