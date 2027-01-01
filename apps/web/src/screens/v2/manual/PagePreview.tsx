import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { pageHref } from './model.js';
import { usePagePicture } from './use-page-picture.js';

/**
 * A small picture of the manual page an answer rests on (ADR 0166), beside the answer on a laptop so the mechanic
 * sees the original at a glance; it opens the page. Nothing is drawn while it loads or when the page has no picture
 * (a page hidden from mechanics has none for them).
 */
export function PagePreview({ documentId, page }: { documentId: string; page: number }) {
  const { t } = useTranslation();
  const picture = usePagePicture(documentId, page);
  if (!picture.url) return null;
  return (
    <Link className="v2-manual-preview" to={pageHref(documentId, page)}>
      <img src={picture.url} alt="" />
      <span>{t('manual.openPage', { page })}</span>
    </Link>
  );
}
