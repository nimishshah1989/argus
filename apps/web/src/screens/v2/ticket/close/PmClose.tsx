import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CommandAction, CommandBody, Config, TicketDetail } from '../../../../api.js';
import { machineLabel, peopleNames } from '../../../../components/format.js';
import { ScreenFooter } from '../../../../ui/v2/close-kit.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { CloseHead } from './CloseHead.js';
import {
  draftFromSaved,
  finishGaps,
  planItems,
  pmCloseBody,
  pmDraftBody,
  pmReady,
  type PmDraft,
} from '../../../../components/pmDraft.js';
import { Checklist, Comments, People, Readings, SaveLine, type Draft } from './pm-close-parts.js';
import { useDraftSave, type SaveState } from './pm-draft-save.js';
import { FinishCheck } from './pm-finish-check.js';
import { PmRequestsCard } from '../parts/PmRequests.js';
import './pm-close.css';

export interface PmCloseProps {
  detail: TicketDetail;
  config: Config;
  personId: string;
  pending: boolean;
  error: string | null;
  command: (action: CommandAction, body: CommandBody) => Promise<boolean>;
  onExit: () => void;
}

/** The machine and the plan behind the job. */
function Heading(props: { detail: TicketDetail; config: Config }) {
  return (
    <section className="v2-card v2-pad">
      <h2 className="v2-h2">{machineLabel(props.detail.ticket, props.config.machines)}</h2>
      <p className="v2-lede">{props.detail.pmPlan?.title ?? props.detail.ticket.problem}</p>
    </section>
  );
}

/** The form itself: heading, save line, people, checklist, readings, comment and Finish. */
function PmForm(
  props: PmCloseProps & {
    draft: PmDraft;
    onChange: Draft;
    saveState: SaveState;
    ready: boolean;
    onFinish: () => void;
    onWaiting: (count: number) => void;
  },
) {
  const { t } = useTranslation();
  const plan = props.detail.pmPlan;
  const { ticks, readings, meter } = planItems(plan);
  const empty = ticks.length === 0 && readings.length === 0;
  const timeZone = props.config.timeZone;
  return (
    <form
      aria-label={t('pm.close.title')}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        props.onFinish();
      }}
    >
      <CloseHead title={t('pm.close.title')} onBack={props.onExit} />
      <Heading detail={props.detail} config={props.config} />
      <SaveLine state={props.saveState} timeZone={timeZone} />
      <People detail={props.detail} names={peopleNames(props.config.people)} timeZone={timeZone} />
      {props.detail.ticket.raisedChannel === 'pm' ? (
        <PmRequestsCard
          of={{ ticketId: props.detail.ticket.id }}
          timeZone={timeZone}
          open
          onWaiting={props.onWaiting}
        />
      ) : null}
      {plan ? null : (
        <Notice tone="plan" title={t('pm.close.noPlan')}>
          {t('pm.close.noPlanHint')}
        </Notice>
      )}
      {plan && empty ? <Notice tone="plan" title={t('pm.close.noChecklist')} /> : null}
      <Checklist ticks={ticks} draft={props.draft} onChange={props.onChange} />
      <Readings readings={readings} meter={meter} draft={props.draft} onChange={props.onChange} />
      <Comments draft={props.draft} onChange={props.onChange} />
      {props.error ? <Notice tone="loss" title={props.error} /> : null}
      <ScreenFooter hint={t('pm.close.hint')}>
        <button type="submit" className="v2-btn v2-btn-primary" disabled={!props.ready}>
          {props.pending ? t('common.saving') : t('pm.close.submit')}
        </button>
      </ScreenFooter>
    </form>
  );
}

/**
 * The PM report (ticket 49c; ADR 0275, 0276): the plant's form with its sections, a note per point and a comment per
 * section, the readings with their units, the machine meter, one closing comment and who did it. It is saved as it is
 * filled, so the technician can leave and come back; Finish files it with `kind: 'report'` through the same command
 * queue as every other close, and the server derives the totals and moves the plan.
 */
export function PmClose(props: PmCloseProps) {
  const plan = props.detail.pmPlan;
  const saved = props.detail.pmDraft ?? null;
  const [draft, setDraft] = useState<PmDraft>(() => draftFromSaved(saved, plan));
  const [checking, setChecking] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const saveState = useDraftSave(
    props.detail.ticket.id,
    pmDraftBody(plan, draft),
    saved?.savedAt ?? null,
  );
  const ready = pmReady(plan, draft, props.pending);
  const gaps = finishGaps(plan, draft);

  async function file(): Promise<void> {
    if (!ready) return;
    const body = pmCloseBody(plan, draft, new Date());
    if (await props.command('close', body as CommandBody)) props.onExit();
  }

  /** Finish files a complete report at once; a report with gaps first opens the step that lists them. */
  function finish(): void {
    if (!ready) return;
    if (gaps.undone.length > 0 || gaps.emptyReadings.length > 0 || waiting > 0) {
      setChecking(true);
      window.scrollTo(0, 0);
      return;
    }
    void file();
  }

  if (checking)
    return (
      <FinishCheck
        {...gaps}
        waiting={waiting}
        total={planItems(plan).ticks.length}
        draft={draft}
        onChange={setDraft}
        pending={props.pending}
        error={props.error}
        onBack={() => setChecking(false)}
        onFinish={() => void file()}
      />
    );

  return (
    <PmForm
      {...props}
      draft={draft}
      onChange={setDraft}
      saveState={saveState}
      ready={ready}
      onFinish={finish}
      onWaiting={setWaiting}
    />
  );
}
