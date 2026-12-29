import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AccessChange } from '@uptimo/shared/access';
import { getConfig } from '../../../api.js';
import { formatDateTime } from '../../../components/format.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { useAccessChanges } from './data.js';

function Rights({ label, keys }: { label: string; keys: string[] }) {
  const { t } = useTranslation();
  if (keys.length === 0) return null;
  return (
    <p>
      <strong>{label}</strong>
      {': '}
      {keys.map((key) => t(`access.cap.${key}`, key)).join(', ')}
    </p>
  );
}

function Change({ change, timeZone }: { change: AccessChange; timeZone?: string }) {
  const { t } = useTranslation();
  const role = change.roleName ?? t(`people.role.${change.roleKey}`, change.roleKey);
  return (
    <li className="v2-card v2-pad v2-stack v2-gap-6">
      <div className="v2-row v2-gap-6">
        <strong>{role}</strong>
        <KeyPill text={t(`access.changes.action.${change.action}`)} tone="neutral" />
      </div>
      <p className="v2-sub">
        {formatDateTime(change.at, timeZone)}
        {change.by ? ` · ${t('access.changes.by', { name: change.by })}` : ''}
      </p>
      {change.renamedFrom ? (
        <p>{t('access.changes.renamed', { name: change.renamedFrom })}</p>
      ) : null}
      <Rights label={t('access.changes.granted')} keys={change.granted} />
      <Rights label={t('access.changes.removed')} keys={change.removed} />
    </li>
  );
}

/** One page of changes; "Older changes" opens the next page under it, so nothing already read moves. */
function Page({ cursor, timeZone }: { cursor: string | null; timeZone?: string }) {
  const { t } = useTranslation();
  const page = useAccessChanges(true, cursor);
  const [older, setOlder] = useState(false);
  if (!page.data) return page.isError ? null : <p>{t('common.loading')}</p>;
  if (cursor === null && page.data.items.length === 0) return <p>{t('access.changes.empty')}</p>;
  const next = page.data.nextCursor;
  return (
    <>
      <ul className="v2-stack v2-gap-6">
        {page.data.items.map((change) => (
          <Change key={change.id} change={change} timeZone={timeZone} />
        ))}
      </ul>
      {next && !older ? (
        <button type="button" className="v2-btn v2-btn-ghost" onClick={() => setOlder(true)}>
          {t('access.changes.older')}
        </button>
      ) : null}
      {next && older ? <Page cursor={next} timeZone={timeZone} /> : null}
    </>
  );
}

/** Who changed the access map, when, and which rights were given or taken away: newest first. */
export function ChangeLog() {
  const { t } = useTranslation();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return (
    <section className="v2-stack v2-gap-8">
      <h3 className="v2-h3">{t('access.changes.title')}</h3>
      <Page cursor={null} timeZone={config.data?.timeZone} />
    </section>
  );
}
