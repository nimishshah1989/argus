import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useOnline } from '../../../data/index.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import type { PmSetupMachine } from '@uptimo/shared/pm-setup';
import { savePmSetup } from './api.js';
import { FillDates, FullDays, type SetupPm } from './Dates.js';
import { cellText, changesOf, draftsOf, needsReason, type MachineDraft } from './setup-model.js';

/** Plain text: a link to the machine here would drop what is being filled in. */
const machineName = (draft: MachineDraft): string => draft.code; // ui-allow: entity-code see above

type RowProps = {
  pm: SetupPm;
  draft: MachineDraft;
  today: string;
  change: (patch: Partial<MachineDraft>) => void;
};

function MachineRow({ pm, draft, today, change }: RowProps) {
  const { t } = useTranslation();
  const name = machineName(draft);
  return (
    <li className="v2-ptype-machine">
      {pm.typeId === null ? (
        <strong>{name}</strong>
      ) : (
        <label className="v2-target">
          <input
            type="checkbox"
            checked={draft.on}
            onChange={(e) => change({ on: e.target.checked })}
          />
          <strong>{name}</strong>
        </label>
      )}
      <span className="v2-ptype-cell">{draft.cell ?? ''}</span>
      {draft.on ? (
        pm.check ? null : (
          <>
            <input
              type="date"
              value={draft.day}
              min={today}
              aria-label={t('pmsetup.nextOf', { name })}
              onChange={(e) => change({ day: e.target.value })}
            />
            {draft.day === '' && draft.before.active ? (
              <span className="v2-crud-hint">
                {cellText(draft.before, { today, check: false }, t)}
              </span>
            ) : null}
          </>
        )
      ) : (
        <input
          type="text"
          value={draft.reason}
          maxLength={200}
          placeholder={t('pmsetup.why')}
          aria-label={t('pmsetup.whyOf', { name })}
          onChange={(e) => change({ reason: e.target.value })}
        />
      )}
    </li>
  );
}

type FormProps = {
  pm: SetupPm;
  machines: readonly PmSetupMachine[];
  category: string;
  today: string;
  onSaved: () => Promise<unknown>;
  onClose: () => void;
};

/** What is being filled in, and its save: only the machines that changed are sent. */
function useMachines({ pm, machines, onSaved, onClose }: FormProps) {
  const online = useOnline();
  const [drafts, setDrafts] = useState(() => draftsOf(machines, pm.typeId));
  const changes = changesOf(drafts);
  const unexplained = needsReason(drafts);
  const save = useMutation({
    mutationFn: () => savePmSetup(pm.typeId, changes),
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
  });
  return {
    ...{ drafts, setDrafts, unexplained, save },
    changed: changes.length,
    ready: !unexplained && changes.length > 0 && online && !save.isPending,
    change: (id: string, patch: Partial<MachineDraft>) =>
      setDrafts((now) => now.map((one) => (one.id === id ? { ...one, ...patch } : one))),
  };
}

const subKey = (pm: SetupPm) =>
  pm.typeId === null ? 'pmsetup.who.full' : pm.check ? 'pmsetup.who.check' : 'pmsetup.who.sub';

/** Which machines of the kind have this PM, why the others do not, and the day it comes next on each. */
export function MachinesAndDates(p: FormProps) {
  const { t } = useTranslation();
  const { pm, today } = p;
  const { drafts, setDrafts, unexplained, save, changed, ready, change } = useMachines(p);
  const title = t('pmsetup.who.title', { name: pm.name });
  const on = drafts.filter((one) => one.on).length;
  return (
    <form
      className="v2-card v2-crud-form v2-ptype-who"
      aria-label={title}
      // The box that fills all dates at once may stay empty: the browser must not hold the save back for it.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) save.mutate();
      }}
    >
      <h2 className="v2-h2">{title}</h2>
      <p className="v2-sub">{t(subKey(pm), { category: p.category })}</p>
      {pm.check ? null : <FillDates {...{ pm, drafts, today }} onFill={setDrafts} />}
      <FullDays {...{ pm, drafts, today }} />
      <ul className="v2-ptype-machines">
        {drafts.map((draft) => (
          <MachineRow
            key={draft.id}
            {...{ pm, draft, today }}
            change={(patch) => change(draft.id, patch)}
          />
        ))}
      </ul>
      <ErrorNotice error={save.error instanceof Error ? save.error.message : ''} />
      <p className="v2-crud-hint" role="status">
        {unexplained
          ? t('pmsetup.need.reason', { name: machineName(unexplained) })
          : t('pmsetup.count', { on, count: drafts.length })}
      </p>
      <div className="v2-crud-actions">
        <button type="button" className="v2-btn v2-btn-ghost" onClick={p.onClose}>
          {t('action.cancel')}
        </button>
        <button type="submit" className="v2-btn v2-btn-primary" disabled={!ready}>
          {save.isPending ? t('common.sending') : t('pmsetup.save', { count: changed })}
        </button>
      </div>
    </form>
  );
}
