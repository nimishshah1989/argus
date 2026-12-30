import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { getMe } from '../../../api.js';
import { patchLogin } from './access-save.js';
import { personHref } from './access-cell.js';
import { NewLogin } from './whatsapp-new-login.js';
import { onPhone, simplePassword, whatsappNumber, whatsappUrl } from './whatsapp-login.js';

/** The person's own login (never a shared floor phone's). */
export const ownLogin = (logins: readonly LoginAdmin[], personId: string) =>
  logins.find((l) => l.personId === personId && !l.shared);

/**
 * The person chose their own password, has signed in, or the login is off: replacing it is asked first.
 * A login still on its first temporary password that nobody used is replaced at once.
 */
export const asksFirst = (person: PersonAdmin, login: LoginAdmin) =>
  !login.mustChangePassword || person.lastSignInAt !== null || !login.active;

type Step = 'idle' | 'ask' | 'noLogin';
const IDLE: Step = 'idle';

/** What one send saves: the username the message names, and the call that sets the new password. */
export type Save = { username: string; save: (password: string) => Promise<unknown> };

/** A login that exists gets a new temporary password (and is switched back on when it was off). */
export const resetSave = (login: LoginAdmin): Save => ({
  username: login.username,
  save: (password) =>
    patchLogin(
      login.id,
      login.active
        ? { temporaryPassword: password }
        : { temporaryPassword: password, active: true },
    ),
});

/** Saves the new password, then points the window opened inside the tap at WhatsApp with the message typed in. */
function useSendLogin(person: PersonAdmin, number: string | null) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: async ({ what, win }: { what: Save; win: Window | null }) => {
      const password = simplePassword(what.username);
      try {
        await what.save(password);
      } catch (error) {
        win?.close();
        throw error;
      }
      const text = t('people.whatsapp.message', {
        name: person.shortName ?? person.name,
        site: window.location.origin,
        username: what.username,
        password,
      });
      if (!number) return setCopyText(text);
      const url = whatsappUrl(number, text, onPhone());
      if (win) win.location.href = url;
      else setBlockedUrl(url);
    },
    onSettled: () =>
      Promise.all(
        ['logins', 'people', 'access'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      ),
  });
  const go = (what: Save, onDone: () => void) => {
    setBlockedUrl(null);
    setCopyText(null);
    // No number: nothing to open; the message is shown to copy instead.
    const win = number ? window.open('', '_blank') : null;
    if (win) win.opener = null;
    send.mutate({ what, win }, { onSuccess: onDone });
  };
  return { send, go, blockedUrl, copyText, closeCopy: () => setCopyText(null) };
}

function Ask(p: { name: string; pending: boolean; yes: () => void; no: () => void }) {
  const { t } = useTranslation();
  return (
    <span role="group" aria-label={t('people.whatsapp.ask', { name: p.name })}>
      <span className="v2-sub">{t('people.whatsapp.askShort')}</span>
      <button
        type="button"
        className="v2-btn v2-btn-secondary v2-btn-small"
        disabled={p.pending}
        onClick={p.yes}
      >
        {t('people.whatsapp.yes')}
      </button>
      <button type="button" className="v2-btn v2-btn-ghost v2-btn-small" onClick={p.no}>
        {t('people.whatsapp.no')}
      </button>
    </span>
  );
}

/**
 * No usable mobile number (30 Dec, Nimish): the same new password, and the ready message shown with a Copy button,
 * so the admin pastes it into WhatsApp themselves. "Add it" opens the person's page to save the number.
 */
function CopyPanel(p: { person: PersonAdmin; text: string; close: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () =>
    navigator.clipboard.writeText(p.text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  // On the page's body: the row's pinned cell makes its own layer, which would draw other rows over the panel.
  return createPortal(
    <div
      className="v2-people-copy"
      role="dialog"
      aria-modal="true"
      aria-label={t('people.whatsapp.copyTitle', { name: p.person.name })}
    >
      <div className="v2-card v2-pad">
        <h2 className="v2-h3">{t('people.whatsapp.copyTitle', { name: p.person.name })}</h2>
        <p className="v2-sub">
          {t(p.person.phone ? 'people.whatsapp.badPhone' : 'people.whatsapp.noPhone')}{' '}
          {t('people.whatsapp.copyHint')}{' '}
          <Link to={personHref(p.person.id)}>{t('people.whatsapp.addPhone')}</Link>
        </p>
        <textarea readOnly rows={8} value={p.text} onFocus={(e) => e.currentTarget.select()} />
        {copied === null ? null : (
          <p role="status" className="v2-sub">
            {t(copied ? 'people.whatsapp.copied' : 'people.whatsapp.copyFailed')}
          </p>
        )}
        <div className="v2-people-actions">
          <button type="button" className="v2-btn v2-btn-primary" onClick={copy}>
            {t('people.whatsapp.copy')}
          </button>
          <button type="button" className="v2-btn v2-btn-ghost" onClick={p.close}>
            {t('people.whatsapp.close')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** What happened: the error, the link to open when the browser blocked the window, or "opened". */
function Result(p: { error: Error | null; blockedUrl: string | null; sent: boolean }) {
  const { t } = useTranslation();
  const { error, blockedUrl, sent } = p;
  return (
    <>
      {error ? (
        <span role="alert" className="v2-sub">
          {error.message}
        </span>
      ) : null}
      {blockedUrl ? (
        <a href={blockedUrl} target="_blank" rel="noreferrer noopener" className="v2-sub">
          {t('people.whatsapp.open')}
        </a>
      ) : sent ? (
        <span role="status" className="v2-sub">
          {t('people.whatsapp.done')}
        </span>
      ) : null}
    </>
  );
}

/**
 * "WhatsApp" in a People row (30 Dec, Nimish): sets a new simple password for this person and opens WhatsApp on
 * their number with the site, user ID and password typed in; the admin presses send in WhatsApp. The window is
 * opened inside the tap, before the password is saved, so the browser does not block it as a pop-up.
 */
export function WhatsAppLogin(p: { person: PersonAdmin; logins: readonly LoginAdmin[] }) {
  // Never on the admin's own row: it would replace their own password and sign them out.
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const login = ownLogin(p.logins, p.person.id);
  if (!me.data || (login && me.data.user.username === login.username)) return null;
  return <WhatsAppButton {...p} login={login} />;
}

function TapButton(p: { name: string; pending: boolean; tap: () => void }) {
  const { t } = useTranslation();
  const label = t('people.whatsapp.label', { name: p.name });
  return (
    <button
      type="button"
      className="v2-btn v2-btn-ghost v2-btn-small"
      aria-label={label}
      title={label}
      disabled={p.pending}
      onClick={p.tap}
    >
      {t('people.whatsapp')}
    </button>
  );
}

function WhatsAppButton({
  login,
  ...p
}: {
  person: PersonAdmin;
  logins: readonly LoginAdmin[];
  login: LoginAdmin | undefined;
}) {
  const [step, setStep] = useState<Step>('idle');
  const [sent, setSent] = useState(false);
  const number = whatsappNumber(p.person.phone);
  const { send, go, blockedUrl, copyText, closeCopy } = useSendLogin(p.person, number);
  const run = (what: Save) =>
    go(what, () => {
      setSent(true);
      setStep('idle');
    });
  const tap = () => {
    setSent(false);
    if (!login) return setStep('noLogin');
    if (asksFirst(p.person, login)) return setStep('ask');
    run(resetSave(login));
  };
  return (
    <span className="v2-people-whatsapp">
      {step === 'noLogin' ? (
        <NewLogin
          person={p.person}
          logins={p.logins}
          pending={send.isPending}
          send={run}
          cancel={() => setStep(IDLE)}
        />
      ) : step === 'ask' && login ? (
        <Ask
          name={p.person.name}
          pending={send.isPending}
          yes={() => run(resetSave(login))}
          no={() => setStep(IDLE)}
        />
      ) : (
        <TapButton name={p.person.name} pending={send.isPending} tap={tap} />
      )}
      {copyText ? <CopyPanel person={p.person} text={copyText} close={closeCopy} /> : null}
      <Result
        error={send.error}
        blockedUrl={blockedUrl}
        sent={sent && !copyText && Boolean(number)}
      />
    </span>
  );
}
