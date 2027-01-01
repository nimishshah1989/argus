import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../../ui/v2/icons.js';
import type { ManualHit } from '@uptimo/shared/manual-library';
import { pageHref, shownRows, type ShownRow } from './model.js';

const ICON: IconName = 'alert';
/** A long passage is cut here; its page link opens the rest. */
const MAX_TEXT = 480;

/**
 * The manual's own rows (ADR 0166): an alarm as "Alarm 2029: Pallet clamp time out", its cause, then what to do as a
 * numbered list; another passage as its English; each with the manual and page it is on. At most three.
 */
export function ManualRows({ hits, most }: { hits: readonly ManualHit[]; most?: number }) {
  const rows = shownRows(hits, most);
  if (rows.length === 0) return null;
  return (
    <ol className="v2-manual-hits">
      {rows.map((row) => (
        <li key={row.hit.id} className="v2-manual-hit">
          <Row row={row} />
        </li>
      ))}
    </ol>
  );
}

function Row({ row }: { row: ShownRow }) {
  const { t } = useTranslation();
  const { hit } = row;
  const where = (
    <Link className="v2-manual-where" to={pageHref(hit.documentId, hit.page)}>
      {t('manual.where', { title: hit.title, page: hit.page })}
    </Link>
  );
  if (row.kind === 'text') {
    const text =
      row.text.length > MAX_TEXT ? `${row.text.slice(0, MAX_TEXT).trimEnd()}…` : row.text;
    return (
      <>
        <p className="v2-manual-text">{text}</p>
        {where}
      </>
    );
  }
  const { alarm } = row;
  return (
    <>
      <strong className="v2-manual-title">
        <span className="v2-manual-alarm" aria-hidden="true">
          <Icon name={ICON} size={16} />
        </span>
        {t('manual.alarmTitle', { code: alarm.code, title: alarm.title })}
      </strong>
      {alarm.cause || alarm.steps.length > 0 ? (
        <dl className="v2-manual-facts">
          {alarm.cause ? (
            <>
              <dt>{t('manual.cause')}</dt>
              <dd>{alarm.cause}</dd>
            </>
          ) : null}
          {alarm.steps.length > 0 ? (
            <>
              <dt>{t('manual.whatToDo')}</dt>
              <dd>
                <ol className="v2-manual-steps">
                  {alarm.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {where}
    </>
  );
}
