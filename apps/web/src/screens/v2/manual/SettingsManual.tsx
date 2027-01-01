import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import type { ManualPageInfo } from '@uptimo/shared/manual-library';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { DeskWho } from '../desk/Frame.js';
import {
  checkPage,
  hiddenRows,
  manualPages,
  oneManual,
  pagePicture,
  pageText,
  setRowHidden,
} from './api.js';
import { WordPairs } from './WordPairs.js';
import { readingState } from './settings-model.js';
import './manual.css';

/**
 * `/settings/manual/:id` (ADR 0166, S94): one manual, for the maintenance head and admin. Its facts, the pages the two
 * readers disagree on (picture beside the text, fix or confirm), the plant's words, and the rows hidden from mechanics.
 */
export function ManualSettingsPage(): ReactNode {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useNav('today', role).map((item) => ({ ...item, current: false }));
  const manual = useQuery({ queryKey: ['manual', id], queryFn: () => oneManual(id) });
  const m = manual.data;
  const allowed = holds(role, 'manuals.manage');
  return (
    <DeskWho>
      <EntityShell nav={nav} title={m ? m.title : t('manual.viewer.loading')}>
        <div className="v2-stack v2-manual">
          <div className="v2-row v2-gap-6">
            <Button small onClick={() => navigate(-1)}>
              {t('manual.admin.back')}
            </Button>
          </div>
          {role !== undefined && !allowed ? (
            <Notice tone="neutral" title={t('plant.noAccess')} />
          ) : null}
          {m && allowed ? (
            <>
              <p className="v2-sub">
                {t('manual.admin.facts', {
                  kind: m.kind ? t(`manual.kind.${m.kind}`) : '',
                  models: m.models.join(', '),
                  date: m.uploadedAt.slice(0, 10),
                })}
                {' · '}
                {t(readingState(m).key, readingState(m).values ?? {})}
                {' · '}
                {t('manual.set.facts', { pages: m.pages, rows: m.codeRows })}
              </p>
              {m.status === 'ready' && !m.meaningSearch ? (
                <p className="v2-sub">{t('manual.set.noMeaning')}</p>
              ) : null}
              <PageCheck id={id} />
              <WordPairs id={id} words={m.words} />
              <Hidden id={id} />
            </>
          ) : null}
        </div>
      </EntityShell>
    </DeskWho>
  );
}

function PageCheck({ id }: { id: string }) {
  const { t } = useTranslation();
  const pages = useQuery({ queryKey: ['manual-pages', id], queryFn: () => manualPages(id) });
  const waiting = (pages.data ?? []).filter((p) => p.status === 'check');
  const [at, setAt] = useState(0);
  const page = waiting[Math.min(at, Math.max(0, waiting.length - 1))];
  return (
    <Panel title={t('manual.admin.check')} sub={t('manual.admin.checkLead')}>
      {pages.isSuccess && waiting.length === 0 ? (
        <p className="v2-sub">{t('manual.admin.checkNone')}</p>
      ) : null}
      {page ? (
        <CheckOne
          key={`${id}-${page.page}`}
          id={id}
          info={page}
          left={waiting.length}
          next={() => setAt(at + 1)}
        />
      ) : null}
    </Panel>
  );
}

function CheckOne(p: { id: string; info: ManualPageInfo; left: number; next: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const text = useQuery({
    queryKey: ['manual-text', p.id, p.info.page],
    queryFn: () => pageText(p.id, p.info.page),
  });
  const picture = useQuery({
    queryKey: ['manual-picture', p.id, p.info.page],
    queryFn: () => pagePicture(p.id, p.info.page),
    staleTime: Infinity,
    retry: false,
  });
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [p.info.page]);
  const save = useMutation({
    mutationFn: (fixed?: string) => checkPage(p.id, p.info.page, fixed),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['manual-pages', p.id] });
      await client.invalidateQueries({ queryKey: ['manual', p.id] });
    },
  });
  const value = draft ?? text.data ?? '';
  return (
    <div className="v2-stack">
      <h3 className="v2-h3">{t('manual.admin.checkPage', { page: p.info.page, left: p.left })}</h3>
      {p.info.unsure.length > 0 ? (
        <Notice tone="risk" title={t('manual.admin.unsure', { codes: p.info.unsure.join(', ') })} />
      ) : null}
      <div className="v2-manual-check">
        {picture.data ? (
          <img
            className="v2-manual-picture"
            src={picture.data}
            alt={t('manual.viewer.of', { page: p.info.page, pages: '' })}
          />
        ) : (
          <p className="v2-sub">{t('manual.viewer.loading')}</p>
        )}
        <textarea
          aria-label={t('manual.viewer.showText')}
          value={value}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
      {save.isSuccess ? <p className="v2-sub">{t('manual.admin.saved')}</p> : null}
      <div className="v2-row v2-gap-6">
        <Button tier="secondary" disabled={save.isPending} onClick={() => save.mutate(undefined)}>
          {t('manual.admin.looksRight')}
        </Button>
        <Button disabled={draft === null || save.isPending} onClick={() => save.mutate(value)}>
          {t('manual.admin.saveFix')}
        </Button>
      </div>
    </div>
  );
}

function Hidden({ id }: { id: string }) {
  const { t } = useTranslation();
  const rows = useQuery({ queryKey: ['manual-hidden', id], queryFn: () => hiddenRows(id) });
  const [shown, setShown] = useState<Set<string>>(new Set());
  const flip = useMutation({
    mutationFn: (v: { row: string; withheld: boolean }) => setRowHidden(v.row, v.withheld),
    onSuccess: (_, v) => {
      const next = new Set(shown);
      if (v.withheld) next.delete(v.row);
      else next.add(v.row);
      setShown(next);
    },
  });
  return (
    <Panel title={t('manual.admin.hidden')} sub={t('manual.admin.hiddenLead')}>
      {rows.isSuccess && rows.data.length === 0 ? (
        <p className="v2-sub">{t('manual.admin.hiddenNone')}</p>
      ) : null}
      <ol className="v2-manual-hits">
        {(rows.data ?? []).map((r) => {
          const open = shown.has(r.id);
          return (
            <li key={r.id} className="v2-manual-hit">
              {r.code ? <strong>{t('manual.alarm', { code: r.code })}</strong> : null}
              <p className="v2-manual-text">{r.text}</p>
              <span className="v2-sub">{t('manual.where', { title: r.title, page: r.page })}</span>
              <div className="v2-row v2-gap-6">
                {open ? <span className="v2-sub">{t('manual.admin.shown')}</span> : null}
                <Button
                  small
                  disabled={flip.isPending}
                  onClick={() => flip.mutate({ row: r.id, withheld: open })}
                >
                  {t(open ? 'manual.admin.hide' : 'manual.admin.show')}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
