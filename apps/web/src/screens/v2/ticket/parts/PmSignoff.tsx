import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  PM_SIGN_SLOTS,
  pmMissingSignatures,
  type PmSignature,
  type PmSignoffReply,
  type PmSignoffs,
  type PmSignSlot,
} from '@uptimo/shared/pm-signoff';
import { formatDateTime } from '../../../../components/format.js';
import { http } from '../../../../data/index.js';
import { Field } from '../../../../ui/v2/close-kit.js';
import { Button } from '../../../../ui/v2/button.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { Panel } from '../../../../ui/v2/panel.js';
import { downloadPdf } from '../../desk/pdf.js';
import './pm-signoff.css';

/** Signs one place on a filed PM report (`POST /api/v1/tickets/:id/pm-signoff`, ADR 0276 rule 5). */
export const signPm = (
  ticketId: string,
  as: PmSignSlot,
  remarks: string,
): Promise<PmSignoffReply> =>
  http<PmSignoffReply>(`/api/v1/tickets/${encodeURIComponent(ticketId)}/pm-signoff`, {
    method: 'POST',
    body: JSON.stringify({ as, ...(remarks.trim() ? { remarks: remarks.trim() } : {}) }),
  });

/** The PM report as the plant's form CE-MTN-F-10 (`GET /api/v1/tickets/:id/pm-pdf`). */
export const downloadPmPdf = (ticket: { id: string; ref: string | null }): Promise<boolean> =>
  downloadPdf(
    `/api/v1/tickets/${encodeURIComponent(ticket.id)}/pm-pdf`,
    `PM_${ticket.ref ?? ticket.id}.pdf`,
  );

/** "Download PM report (PDF)": the form, with its status line until everyone has signed. */
export function PmPdfButton({ ticket }: { ticket: { id: string; ref: string | null } }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void downloadPmPdf(ticket).then((ok) => {
            setFailed(!ok);
            setBusy(false);
          });
        }}
      >
        {t('pm.sign.pdf')}
      </Button>
      {failed ? <Notice tone="loss" title={t('detail.pdfFailed')} /> : null}
    </>
  );
}

/** One place on the form: who signed and when, with their remarks, or "Not signed yet". */
function Signed({
  slot,
  sig,
  timeZone,
}: {
  slot: PmSignSlot;
  sig?: PmSignature;
  timeZone?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="v2-pm-sign">
      <div className="v2-pm-sign-label">{t(`pm.sign.slot.${slot}`)}</div>
      {sig ? (
        <div>
          <strong>{sig.name}</strong>
          <span className="v2-pm-sign-when">
            {' · '}
            {formatDateTime(sig.at, timeZone, true)}
          </span>
          {sig.remarks ? <p className="v2-pm-sign-remarks">{sig.remarks}</p> : null}
        </div>
      ) : (
        <div className="v2-pm-sign-missing">{t('pm.sign.notYet')}</div>
      )}
    </div>
  );
}

/** The form a person signs one place with: optional remarks, then sign or go back. */
function SignForm(props: {
  slot: PmSignSlot;
  busy: boolean;
  onSign: (remarks: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [remarks, setRemarks] = useState('');
  return (
    <div className="v2-pm-sign-form">
      <Field id="pm-sign-remarks" label={t('pm.sign.remarks')}>
        <textarea
          id="pm-sign-remarks"
          value={remarks}
          maxLength={1000}
          placeholder={t(`pm.sign.remarksHint.${props.slot}`)}
          onChange={(event) => setRemarks(event.target.value)}
        />
      </Field>
      <div className="v2-ticket-buttons">
        <Button primary disabled={props.busy} onClick={() => props.onSign(remarks)}>
          {t(`pm.sign.confirm.${props.slot}`)}
        </Button>
        <Button disabled={props.busy} onClick={props.onCancel}>
          {t('pm.sign.cancel')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The signatures on a filed PM report (ADR 0276 rules 5 and 6, the plant's form CE-MTN-F-10): the maintenance
 * supervisor signs the work, production takes the machine back, and the maintenance head or works manager reviews it
 * with remarks. A place this login may sign has its button; the line under the title says what is still missing.
 */
export function PmSignoffCard(props: {
  ticketId: string;
  signoffs: PmSignoffs | undefined;
  signable: readonly PmSignSlot[];
  timeZone?: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<PmSignSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = pmMissingSignatures(props.signoffs);
  const sub =
    missing.length === 0
      ? t('pm.sign.allSigned')
      : t('pm.sign.missing', {
          list: missing.map((slot) => t(`pm.sign.missingSlot.${slot}`)).join(', '),
        });
  const sign = (slot: PmSignSlot, remarks: string) => {
    setBusy(true);
    setError(null);
    signPm(props.ticketId, slot, remarks)
      .then(() => queryClient.invalidateQueries({ queryKey: ['ticket'] }))
      .then(() => setOpen(null))
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setBusy(false));
  };
  // A report filed before sign-off was in the app was signed on paper, if at all: one quiet line, no empty places.
  if (props.signoffs === undefined)
    return (
      <Panel title={t('pm.sign.title')} sub={t('pm.sign.before')}>
        {null}
      </Panel>
    );
  return (
    <Panel title={t('pm.sign.title')} sub={sub}>
      {PM_SIGN_SLOTS.map((slot) => (
        <div key={slot}>
          <Signed slot={slot} sig={props.signoffs?.[slot]} timeZone={props.timeZone} />
          {props.signable.includes(slot) && open !== slot ? (
            <Button small tier="secondary" onClick={() => setOpen(slot)}>
              {t(`pm.sign.open.${slot}`)}
            </Button>
          ) : null}
          {open === slot ? (
            <SignForm
              slot={slot}
              busy={busy}
              onSign={(remarks) => sign(slot, remarks)}
              onCancel={() => setOpen(null)}
            />
          ) : null}
        </div>
      ))}
      {error ? <Notice tone="loss" title={error} /> : null}
    </Panel>
  );
}
