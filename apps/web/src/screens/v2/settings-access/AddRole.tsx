import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessRole } from '@uptimo/shared/access';
import { LOGIN_ROLES } from '@uptimo/shared/people';
import { ApiError } from '../../../data/index.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { useAddRole } from './data.js';

/** The form's two fields: the role's name and the built-in role it works like. */
function Fields(props: {
  name: string;
  base: string;
  onName: (name: string) => void;
  onBase: (base: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <label className="v2-select-field">
        {t('access.add.name')}
        <input
          aria-label={t('access.add.name')}
          value={props.name}
          maxLength={60}
          required
          onChange={(e) => props.onName(e.target.value)}
        />
      </label>
      <label className="v2-select-field">
        {t('access.add.base')}
        <select
          aria-label={t('access.add.base')}
          value={props.base}
          onChange={(e) => props.onBase(e.target.value)}
        >
          {LOGIN_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`people.role.${role}`)}
            </option>
          ))}
        </select>
      </label>
      <p className="v2-sub">{t('access.add.help')}</p>
    </>
  );
}

/** A new role: its name and the built-in role it works like. It starts with what that role holds at this plant now. */
export function AddRole(props: { disabled: boolean; onAdded: (role: AccessRole) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [base, setBase] = useState<string>('technician');
  const add = useAddRole((role) => {
    setOpen(false);
    setName('');
    props.onAdded(role);
  });
  if (!open)
    return (
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        {t('access.add')}
      </button>
    );
  return (
    <form
      className="v2-card v2-stack v2-gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate({ name: name.trim(), base });
      }}
    >
      <h3 className="v2-h3">{t('access.add')}</h3>
      <Fields name={name} base={base} onName={setName} onBase={setBase} />
      <ErrorNotice error={add.error instanceof ApiError ? add.error.message : ''} />
      <div className="v2-row v2-gap-6">
        <button
          type="submit"
          className="v2-btn v2-btn-primary"
          disabled={add.isPending || name.trim() === ''}
        >
          {t('access.add.save')}
        </button>
        <button type="button" className="v2-btn v2-btn-ghost" onClick={() => setOpen(false)}>
          {t('access.add.cancel')}
        </button>
      </div>
    </form>
  );
}
