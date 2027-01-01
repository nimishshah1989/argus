import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { pagePicture } from './api.js';
import { pageHref } from './model.js';

/**
 * A small picture of the manual page an answer rests on (ADR 0166), beside the answer on a laptop so the mechanic
 * sees the original at a glance; it opens the page. Nothing is drawn while it loads or when the page has no picture
 * (a page hidden from mechanics has none for them).
 */
export function PagePreview({ documentId, page }: { documentId: string; page: number }) {
  const { t } = useTranslation();
  const picture = useQuery({
    queryKey: ['manual-picture', documentId, page],
    queryFn: () => pagePicture(documentId, page),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    const url = picture.data;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [picture.data]);
  if (!picture.data) return null;
  return (
    <Link className="v2-manual-preview" to={pageHref(documentId, page)}>
      <img src={picture.data} alt="" />
      <span>{t('manual.openPage', { page })}</span>
    </Link>
  );
}
