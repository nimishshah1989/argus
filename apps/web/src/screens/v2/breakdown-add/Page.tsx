import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getConfig, getMe, type Config } from '../../../api.js';
import { ApiError, holds } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { EntityShell } from '../entity/EntityShell.js';
import { LiveFrame } from '../live-frame.js';
import { BREAKDOWN_LOG_ENTRY } from '../breakdown-log/Page.js';
import { addPast, LOG_PATH } from './api.js';
import { BreakdownForm } from './Form.js';
import { PendingPhotos } from '../ticket-photos/Photos.js';
import { uploadPhoto } from '../ticket-photos/api.js';
import { addReady, blankAdd, pastBody, type AddValues } from './model.js';

/** The server's words for a refusal (an overlap, a time in the future), or the plain "could not save". */
function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

function AddForm({ config }: { config: Config }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [values, setValues] = useState<AddValues>(() => blankAdd(config));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const update = (patch: Partial<AddValues>) => setValues((v) => ({ ...v, ...patch }));
  const ready = addReady(values);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    setPending(true);
    setError(null);
    try {
      const { ticket } = await addPast(pastBody(values, config.timeZone));
      // The breakdown is saved; a photo that fails to go up is missing from its ticket's Photos, to add again there.
      await Promise.allSettled(photos.map((photo) => uploadPhoto(ticket.id, photo)));
      await client.invalidateQueries();
      void navigate(`/desk/${encodeURIComponent(ticket.id)}`);
    } catch (failure) {
      setError(failureText(failure, t('bdReview.add.failed')));
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} aria-label={t('bdReview.add.title')} className="v2-stack v2-ticket-gap">
      <p className="v2-sub">{t('bdReview.add.sub')}</p>
      <BreakdownForm values={values} update={update} config={config} />
      {/* Once Save is pressed the photos are on their way: one added now would be lost with the form. */}
      {pending ? null : <PendingPhotos files={photos} onChange={setPhotos} />}
      {error ? <Notice tone="loss" title={error} /> : null}
      {ready ? null : <p className="v2-sub">{t('bdReview.add.needs')}</p>}
      <div className="v2-ticket-buttons">
        <Button onClick={() => navigate(LOG_PATH)}>{t('common.back')}</Button>
        <button type="submit" disabled={!ready || pending} className="v2-btn v2-btn-primary">
          {pending ? t('common.saving') : t('bdReview.add.save')}
        </button>
      </div>
    </form>
  );
}

/**
 * `/analytics/breakdowns/new` (Bhaven's review row 58, ADR 0212): log a breakdown by hand with the old platform's
 * fields. It is saved as a closed breakdown with its report, then its ticket opens. Only a login that may file a
 * breakdown report late (`tickets.late_report`) gets the form; anyone else is told so.
 */
export function AddBreakdownPage() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const allowed = holds(role, 'tickets.late_report');
  return (
    <LiveFrame entry={BREAKDOWN_LOG_ENTRY}>
      {(nav) => (
        <EntityShell nav={nav} title={t('bdReview.add.title')}>
          {role === undefined || !config.data ? (
            <p className="v2-sub">{t('common.loading')}</p>
          ) : allowed ? (
            <AddForm config={config.data} />
          ) : (
            <Notice tone="neutral" title={t('bdReview.add.notAllowed')} />
          )}
        </EntityShell>
      )}
    </LiveFrame>
  );
}
