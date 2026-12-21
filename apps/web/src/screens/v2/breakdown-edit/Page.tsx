import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { getConfig, getMe, getTicket, type BreakdownReport, type Config } from '../../../api.js';
import { ApiError, holds } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Field } from '../../../ui/v2/close-kit.js';
import { Notice } from '../../../ui/v2/notice.js';
import { BreakdownForm } from '../breakdown-add/Form.js';
import { DeskWho, useDeskNav } from '../desk/Frame.js';
import { TicketPhotos } from '../ticket-photos/Photos.js';
import { EntityShell } from '../entity/EntityShell.js';
import { editReport } from './api.js';
import { editBody, editReady, editValues, unchanged, type EditValues } from './model.js';

const ticketPath = (id: string): string => `/desk/${encodeURIComponent(id)}`;

/** The server's words for a refusal (a code the plant does not have), or the plain "could not save". */
function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

function EditForm(p: { ticketId: string; report: BreakdownReport; config: Config }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [values, setValues] = useState<EditValues>(() => editValues(p.report));
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<EditValues>) => setValues((v) => ({ ...v, ...patch }));
  const body = editBody(p.report, values, reason);
  const ready = editReady(values) && !unchanged(body);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    setPending(true);
    setError(null);
    try {
      await editReport(p.ticketId, body);
      await client.invalidateQueries();
      void navigate(ticketPath(p.ticketId));
    } catch (failure) {
      setError(failureText(failure, t('bdReview.edit.failed')));
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      aria-label={t('bdReview.edit.title')}
      className="v2-stack v2-ticket-gap"
    >
      <p className="v2-sub">{t('bdReview.edit.sub')}</p>
      <BreakdownForm values={values} update={update} config={p.config} editing />
      <section className="v2-card v2-pad v2-stack v2-ticket-gap">
        <Field id="edit-reason" label={t('bdReview.edit.reason')}>
          <input
            id="edit-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </section>
      {error ? <Notice tone="loss" title={error} /> : null}
      {editReady(values) ? null : <p className="v2-sub">{t('bdReview.edit.needs')}</p>}
      {editReady(values) && unchanged(body) ? (
        <p className="v2-sub">{t('bdReview.edit.nothing')}</p>
      ) : null}
      <div className="v2-ticket-buttons">
        <Button onClick={() => navigate(ticketPath(p.ticketId))}>{t('common.back')}</Button>
        <button type="submit" disabled={!ready || pending} className="v2-btn v2-btn-primary">
          {pending ? t('common.saving') : t('bdReview.edit.save')}
        </button>
      </div>
    </form>
  );
}

/** What stands in for the form: loading, a login that may not edit, or a ticket with no report. */
function EditBody({ id }: { id: string }) {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const detail = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => getTicket(id),
    enabled: Boolean(id),
  });
  if (role !== undefined && !holds(role, 'tickets.correct'))
    return <Notice tone="neutral" title={t('bdReview.edit.notAllowed')} />;
  if (detail.data && !detail.data.report)
    return <Notice tone="neutral" title={t('bdReview.edit.noReport')} />;
  if (detail.error) return <Notice tone="loss" title={t('bdReview.edit.noReport')} />;
  if (role === undefined || !config.data || !detail.data?.report)
    return <p className="v2-sub">{t('common.loading')}</p>;
  return (
    <>
      <EditForm ticketId={detail.data.ticket.id} report={detail.data.report} config={config.data} />
      <TicketPhotos ticketId={detail.data.ticket.id} canAdd />
    </>
  );
}

/**
 * `/desk/<id>/edit` (Bhaven's review row 56, ADR 0214): the admin's Edit of a breakdown's report in the old
 * platform's form. Saving changes the report in one step, keeps old and new in the audit trail, and goes back to
 * the ticket.
 */
export function EditBreakdownPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  return (
    <DeskWho>
      <EntityShell nav={nav} title={t('bdReview.edit.title')}>
        <div className="v2-desk">
          <EditBody id={id} />
        </div>
      </EntityShell>
    </DeskWho>
  );
}
