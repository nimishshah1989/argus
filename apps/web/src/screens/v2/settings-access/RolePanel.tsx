import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import { ApiError } from '../../../data/index.js';
import { setViewingAs, viewingAs } from '../../../data/index.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { useDeleteRole, useResetRole, useSaveRole } from './data.js';
import { draftOf, isDirty, mayDelete, patchOf, type Draft } from './model.js';
import { RoleEditor } from './RoleEditor.js';
import { RoleLogins } from './RoleLogins.js';

type T = ReturnType<typeof useTranslation>['t'];
export const nameOf = (role: AccessRole, t: T): string =>
  role.name ?? t(`people.role.${role.key}`, role.key);

/** The draft of one role and the three things done with it: save, reset to the built-in rules, delete. */
function useRoleDraft(role: AccessRole, onGone: () => void) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Draft>(() => draftOf(role));
  const [done, setDone] = useState('');
  // A saved or reset role comes back from the server: the draft starts again from what is stored.
  useEffect(() => setDraft(draftOf(role)), [role]);
  const save = useSaveRole((saved) => setDone(t('access.saved', { role: nameOf(saved, t) })));
  const reset = useResetRole((saved) =>
    setDone(t('access.reset.done', { role: nameOf(saved, t) })),
  );
  const remove = useDeleteRole(onGone);
  const failure = save.error ?? reset.error ?? remove.error;
  return {
    draft,
    done,
    dirty: isDirty(role, draft),
    busy: save.isPending || reset.isPending || remove.isPending,
    saving: save.isPending,
    error: failure instanceof ApiError ? failure.message : '',
    change: (next: Draft) => {
      setDone('');
      setDraft(next);
    },
    discard: () => setDraft(draftOf(role)),
    save: () => save.mutate({ key: role.key, patch: patchOf(role, draft) }),
    reset: () => reset.mutate(role.key),
    remove: () => remove.mutate(role.key),
  };
}
type RoleDraft = ReturnType<typeof useRoleDraft>;

/** Save and Discard, then what only some roles have: reset (a changed built-in one) or delete (one made here). */
function Actions({ role, state, fixed }: { role: AccessRole; state: RoleDraft; fixed: boolean }) {
  const { t } = useTranslation();
  const unnamed = !role.system && state.draft.name.trim() === '';
  return (
    <div className="v2-row v2-gap-6">
      <button
        type="button"
        className="v2-btn v2-btn-primary"
        disabled={fixed || !state.dirty || unnamed}
        onClick={state.save}
      >
        {state.saving ? t('access.saving') : t('access.save')}
      </button>
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        disabled={fixed || !state.dirty}
        onClick={state.discard}
      >
        {t('access.discard')}
      </button>
      {role.system && role.changed ? (
        <button
          type="button"
          className="v2-btn v2-btn-ghost"
          disabled={fixed}
          onClick={state.reset}
        >
          {t('access.reset')}
        </button>
      ) : null}
      {role.system ? null : (
        <button
          type="button"
          className="v2-btn v2-btn-ghost"
          disabled={fixed || !mayDelete(role)}
          onClick={state.remove}
        >
          {t('access.delete')}
        </button>
      )}
    </div>
  );
}

/** The role's name; a role made here also says which built-in role it works like, and can be renamed. */
function Head({ role, state, fixed }: { role: AccessRole; state: RoleDraft; fixed: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="v2-row v2-gap-6">
        <h3 className="v2-h3">{nameOf(role, t)}</h3>
        {role.system ? null : (
          <KeyPill
            text={t('access.role.worksLike', { base: t(`people.role.${role.base}`) })}
            tone="neutral"
          />
        )}
      </div>
      {role.system ? null : (
        <label className="v2-select-field">
          {t('access.rename')}
          <input
            aria-label={t('access.rename')}
            value={state.draft.name}
            maxLength={60}
            disabled={fixed}
            onChange={(e) => state.change({ ...state.draft, name: e.target.value })}
          />
        </label>
      )}
    </>
  );
}

/** "See the app as this role": only once there is nothing unsaved, so what is seen is what is stored. */
function ViewAs({ role, disabled }: { role: AccessRole; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="v2-stack v2-gap-6">
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        disabled={disabled}
        onClick={() => setViewingAs(role.key)}
      >
        {t('access.viewAs', { role: nameOf(role, t) })}
      </button>
      <p className="v2-sub">{t('access.viewAs.help')}</p>
    </div>
  );
}

/** The chosen role: its name, the grid, Save and Discard, then reset or delete, view as, and its logins. */
export function RolePanel(props: {
  map: AccessMap;
  role: AccessRole;
  online: boolean;
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const { map, role, online } = props;
  const state = useRoleDraft(role, props.onGone);
  const looking = viewingAs() !== null;
  const fixed = !online || state.busy || looking;
  const name = nameOf(role, t);
  return (
    <section className="v2-stack v2-gap-8 v2-access-panel" aria-label={name}>
      <Head role={role} state={state} fixed={fixed} />
      <RoleEditor
        map={map}
        role={role}
        roleName={name}
        draft={state.draft}
        disabled={fixed}
        onChange={state.change}
      />
      {state.dirty ? <p role="status">{t('access.unsaved')}</p> : null}
      {state.done && !state.dirty ? <p role="status">{state.done}</p> : null}
      <ErrorNotice error={state.error} />
      <Actions role={role} state={state} fixed={fixed} />
      {!role.system && !mayDelete(role) ? (
        <p className="v2-sub">{t('access.delete.blocked')}</p>
      ) : null}
      <ViewAs role={role} disabled={!online || state.dirty || looking} />
      <RoleLogins role={role} disabled={fixed} />
    </section>
  );
}
