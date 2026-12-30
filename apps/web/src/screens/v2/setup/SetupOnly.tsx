import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import { holds, http } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { useAccessData } from '../settings-people/access-save.js';
import {
  SETUP_ONLY_BASE,
  SETUP_ONLY_NAME,
  mayBecomeSetupOnly,
  onSetupOnly,
  setupOnlyGrants,
  setupOnlyRole,
} from './setup-only-model.js';

/** Makes the "Setup only" role the first time, then puts the login on it (ADR 0365). */
async function giveSetupOnly(roles: readonly AccessRole[], loginId: string): Promise<void> {
  const role =
    setupOnlyRole(roles) ??
    (await http<AccessRole>('/api/v1/access/roles', {
      method: 'POST',
      body: JSON.stringify({
        name: SETUP_ONLY_NAME,
        base: SETUP_ONLY_BASE,
        capabilities: setupOnlyGrants(),
      }),
    }));
  await http<LoginAdmin>(`/api/v1/logins/${encodeURIComponent(loginId)}`, {
    method: 'PUT',
    body: JSON.stringify({ accessRoleId: role.id }),
  });
}

/**
 * Let someone else fill it (S90, ADR 0365): the admin gives a person's login the "Setup only" role, which opens on the
 * setup sheet and holds nothing else: no logins, no access, no Desk. Shown only to whoever manages access.
 */
export function SetupOnlyCard({ role }: { role: string | undefined }) {
  const { t } = useTranslation();
  const allowed = holds(role, 'people.access_map') && holds(role, 'people.manage');
  const data = useAccessData(allowed);
  const client = useQueryClient();
  const [loginId, setLoginId] = useState('');
  const give = useMutation({
    mutationFn: () => giveSetupOnly(data.roles, loginId),
    onSuccess: () => {
      setLoginId('');
      void client.invalidateQueries({ queryKey: ['access'] });
      void client.invalidateQueries({ queryKey: ['logins'] });
    },
  });
  if (!allowed || !data.ready) return null;
  const current = setupOnlyRole(data.roles);
  const on = onSetupOnly(data.logins, current);
  const options = mayBecomeSetupOnly(data.logins, current).map((login) => ({
    key: login.id,
    label: login.username,
  }));
  const title = t('setupOnly.title');
  return (
    <section className="v2-card v2-pad v2-setup-step" aria-label={title}>
      <div className="v2-card-head">
        <h3 className="v2-h3">{title}</h3>
      </div>
      <p className="v2-crud-hint">{t('setupOnly.sub')}</p>
      {on.length ? (
        <p className="v2-crud-hint">
          {t('setupOnly.on', { names: on.map((login) => login.username).join(', ') })}
        </p>
      ) : null}
      <div className="v2-setup-actions">
        <SelectField
          label={t('setupOnly.pick')}
          all={t('setupOnly.choose')}
          value={loginId}
          options={options}
          onChange={setLoginId}
        />
        <Button
          tier="secondary"
          disabled={!loginId || give.isPending}
          onClick={() => give.mutate()}
        >
          {t('setupOnly.give')}
        </Button>
      </div>
      {give.isError ? <p className="v2-crud-hint">{t('setupOnly.failed')}</p> : null}
      <p className="v2-crud-hint">
        {t('setupOnly.noLogin')}{' '}
        <Link to="/settings/people" className="v2-link">
          {t('setupOnly.people')}
        </Link>
      </p>
    </section>
  );
}
