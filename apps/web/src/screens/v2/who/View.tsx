import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getActingChoices, getMe } from '../../../api.js';
import { useOnline } from '../../../data/index.js';
import { actAs } from '../../../faces/signin/act-as.js';
import { offlineNotice } from '../../../patterns/view-state.js';
import { landingPath } from '../../../roles.js';
import { leaveThisPhone, SignOutPrompt } from '../../../ui/v2/account-sheet.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { ErrorState } from '../../../ui/v2/screen-states.js';
import { AuthFrame } from '../sign-in/frame.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { whoChoices, whoError } from './model.js';

/** "Your name" from the people this phone may choose (GET /auth/acting); a failed load shows the error state with retry. */
function NamePicker({ value, set }: { value: string; set: (id: string) => void }): ReactElement {
  const { t } = useTranslation();
  const choices = useQuery({ queryKey: ['acting-choices'], queryFn: getActingChoices });
  if (choices.isError && !choices.data)
    return <ErrorState onRetry={() => void choices.refetch()} />;
  return (
    <SelectField
      label={t('signin.yourName')}
      all={t('signin.selectName')}
      value={value}
      options={whoChoices(choices.data?.people ?? []).map((p) => ({ key: p.id, label: p.name }))}
      onChange={set}
    />
  );
}

/** The who step's way back asks first: signing out ends this phone's session and its alerts. */
function SignOutAsk({ onCancel }: { onCancel: () => void }): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  async function signOutNow(): Promise<void> {
    await leaveThisPhone();
    void navigate('/login');
  }
  return (
    <section aria-label={t('account.signOutTitle')} className="v2-crud-form">
      <h2 className="v2-h3">{t('account.signOutTitle')}</h2>
      <SignOutPrompt onCancel={onCancel} onConfirm={() => void signOutNow()} />
    </section>
  );
}

/** S19 "Who is using this phone" on the v2 kit: v1's exact flow, laid out like the sign-in card (step 2 of 2). */
export function WhoView(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const [personId, setPersonId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const user = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const ready = Boolean(personId) && online && !busy;
  const offline = offlineNotice(online, false);

  async function send(): Promise<void> {
    if (!ready) return;
    setError('');
    setBusy(true);
    try {
      const me = await actAs(queryClient, personId);
      void navigate(landingPath(me.user.role));
    } catch (caught) {
      setError(t(whoError(caught) ?? 'kit.wizard.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title={t('signin.whoTitle')} step={t('kit.wizard.step', { n: 2, total: 2 })}>
      <p className="v2-auth-who">
        {t('signin.signedInAs')} <strong>{user?.username ?? ''}</strong>
        {user?.shared ? ` · ${t('signin.sharedPhone')}` : null}
      </p>
      <p className="v2-auth-lede">{t('signin.whoLede')}</p>
      <ErrorNotice error={error} />
      {offline ? (
        <p role="status" className="v2-sub">
          {t(offline)}
        </p>
      ) : null}
      <div className="v2-auth-form">
        <NamePicker value={personId} set={setPersonId} />
        <Button primary disabled={!ready} onClick={() => void send()}>
          {t('signin.continue')}
        </Button>
        <Button onClick={() => setConfirming(true)}>{t('login.signIn')}</Button>
      </div>
      {confirming ? <SignOutAsk onCancel={() => setConfirming(false)} /> : null}
    </AuthFrame>
  );
}
