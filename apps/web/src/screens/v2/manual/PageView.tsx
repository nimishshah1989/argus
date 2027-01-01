/* eslint-disable i18next/no-literal-string -- ids, keys and classes only; every visible word goes through t() */
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { ApiError, holds } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { EntityShell } from '../entity/EntityShell.js';
import { DeskWho, useDeskNav } from '../desk/Frame.js';
import { oneManual, pagePicture, pageText } from './api.js';
import { pageHref } from './model.js';
import './manual.css';

/**
 * `/desk/manual/:id/:page` (ADR 0166, S94): one page of a manual, as a full page. The picture is the original,
 * upright; the text as read opens under it for those who look after manuals. Back returns to the results.
 */
export function ManualPageView(): ReactNode {
  const { t } = useTranslation();
  const { id = '', page: raw = '1' } = useParams();
  const page = Math.max(1, Number.parseInt(raw, 10) || 1);
  const navigate = useNavigate();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  const manual = useQuery({ queryKey: ['manual', id], queryFn: () => oneManual(id) });
  const title = manual.data
    ? t('manual.viewer.title', { title: manual.data.title, page })
    : t('manual.viewer.loading');
  const pages = manual.data?.pages ?? 0;
  return (
    <DeskWho>
      <EntityShell nav={nav} title={title}>
        <div className="v2-stack v2-manual">
          <div className="v2-row v2-gap-6">
            <Button small onClick={() => navigate(-1)}>
              {t('manual.viewer.back')}
            </Button>
            {pages > 0 ? (
              <span className="v2-sub">{t('manual.viewer.of', { page, pages })}</span>
            ) : null}
            <PageNav id={id} page={page} pages={pages} />
          </div>
          <Picture id={id} page={page} />
          <PageNav id={id} page={page} pages={pages} />
          {holds(role, 'manuals.manage') ? <ReadText id={id} page={page} /> : null}
        </div>
      </EntityShell>
    </DeskWho>
  );
}

/** Previous and next page; the copy under the picture is not a second landmark. */
function PageNav(p: { id: string; page: number; pages: number; label?: string }) {
  const { t } = useTranslation();
  const links = (
    <>
      {p.page > 1 ? (
        <Link className={tierClass('secondary', true)} to={pageHref(p.id, p.page - 1)} replace>
          {t('manual.viewer.previous', { page: p.page - 1 })}
        </Link>
      ) : null}
      {p.pages === 0 || p.page < p.pages ? (
        <Link className={tierClass('secondary', true)} to={pageHref(p.id, p.page + 1)} replace>
          {t('manual.viewer.next', { page: p.page + 1 })}
        </Link>
      ) : null}
    </>
  );
  return p.label ? (
    <nav className="v2-manual-pages" aria-label={p.label}>
      {links}
    </nav>
  ) : (
    <div className="v2-manual-pages">{links}</div>
  );
}

function Picture({ id, page }: { id: string; page: number }) {
  const { t } = useTranslation();
  const picture = useQuery({
    queryKey: ['manual-picture', id, page],
    queryFn: () => pagePicture(id, page),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    const url = picture.data;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [picture.data]);
  if (picture.isPending) return <p className="v2-sub">{t('manual.viewer.loading')}</p>;
  if (picture.isError) {
    const status = picture.error instanceof ApiError ? picture.error.status : undefined;
    return (
      <Notice
        tone="neutral"
        title={t(status === 403 ? 'manual.viewer.hidden' : 'manual.viewer.noPicture')}
      />
    );
  }
  return (
    <img
      className="v2-manual-picture"
      src={picture.data}
      alt={t('manual.viewer.title', { title: '', page }).replace(/^ · /, '')}
    />
  );
}

function ReadText({ id, page }: { id: string; page: number }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const text = useQuery({
    queryKey: ['manual-text', id, page],
    queryFn: () => pageText(id, page),
    enabled: open,
  });
  return (
    <div className="v2-stack">
      <Button small tier="ghost" onClick={() => setOpen(!open)}>
        {t(open ? 'manual.viewer.hideText' : 'manual.viewer.showText')}
      </Button>
      {open ? (
        <>
          <p className="v2-sub">{t('manual.viewer.textNote')}</p>
          <p className="v2-manual-read">{text.data ?? ''}</p>
        </>
      ) : null}
    </div>
  );
}
