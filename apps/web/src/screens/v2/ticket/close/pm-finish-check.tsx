import { useTranslation } from 'react-i18next';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import type { PmDraft } from '../../../../components/pmDraft.js';
import { Field, ScreenFooter } from '../../../../ui/v2/close-kit.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { pmReadingText, pmTickText } from '../../pm-points.js';
import { CloseHead } from './CloseHead.js';
import type { Draft } from './pm-close-parts.js';

/** The unticked points (a risk) and the empty readings (a warning), by the form's words. */
function Gaps(props: {
  undone: PmChecklistItem[];
  emptyReadings: PmChecklistItem[];
  total: number;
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
              <li key={item.id}>{pmTickText(item)}</li>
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

/**
 * The step Finish opens when the report has gaps (ADR 0276): the points left unticked and the readings left empty,
 * listed by the form's words. Unticked points need a reason before the report is filed; empty readings are a warning
 * only. Back returns to the form as it was; nothing is lost, the draft is saved.
 */
export function FinishCheck(props: {
  undone: PmChecklistItem[];
  emptyReadings: PmChecklistItem[];
  total: number;
  draft: PmDraft;
  onChange: Draft;
  pending: boolean;
  error: string | null;
  onBack: () => void;
  onFinish: () => void;
}) {
  const { t } = useTranslation();
  const needsReason = props.undone.length > 0;
  const ready = !props.pending && (!needsReason || props.draft.undoneReason.trim() !== '');
  return (
    <div className="flex flex-col gap-4">
      <CloseHead title={t('pm.finish.title')} onBack={props.onBack} />
      <Gaps undone={props.undone} emptyReadings={props.emptyReadings} total={props.total} />
      {needsReason ? (
        <Field id="pm-undone-reason" label={t('pm.finish.reason')}>
          <textarea
            id="pm-undone-reason"
            rows={3}
            maxLength={1000}
            required
            placeholder={t('pm.finish.reasonPlaceholder')}
            value={props.draft.undoneReason}
            onChange={(event) =>
              props.onChange((current) => ({ ...current, undoneReason: event.target.value }))
            }
          />
        </Field>
      ) : null}
      {props.error ? <Notice tone="loss" title={props.error} /> : null}
      <ScreenFooter hint={needsReason ? t('pm.finish.hintReason') : t('pm.finish.hint')}>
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
