/* eslint-disable i18next/no-literal-string -- routes and ids only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getMe } from '../../../../api.js';
import { mayOpenDesk } from '../../../../roles.js';
import { useFloorData } from '../../../../faces/floor/use-floor.js';
import { BottomSheet } from '../../../../ui/v2/bottom-sheet.js';
import { Button, LinkButton, PageActions } from '../../../../ui/v2/button.js';
import type { DrawerSpec } from '../../../../ui/v2/drawer.js';
import { FloorPanel } from '../../../../ui/v2/floor-kit.js';
import { Form } from '../../../../ui/v2/form-sheet.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { Panel } from '../../../../ui/v2/panel.js';
import { Skeleton } from '../../../../ui/v2/screen-states.js';
import { tabsModel } from '../../floor/adapter.js';
import { FloorFrame } from '../../floor/View.js';
import { DeskFrame } from '../Frame.js';
import {
  merged,
  REQUESTS_PATH,
  WAITING_VIEW,
  FLOOR_REQUESTS_PATH,
  type RequestRow,
  type RequestSheet,
  type RequestSource,
} from './kinds.js';
import { useRequestSources as useSources } from './sources.js';
import { Icon } from '../../../../ui/v2/icons.js';
import { KIND_ICON, RequestList } from './RequestList.js';
import './requests.css';

type Opened = null | 'pick' | RequestSource['kind'];

/** The "New request" picker: one big button per kind the login may start, with its one-line hint. */
function Picker(p: { sources: RequestSource[]; onPick: (s: RequestSource) => void }) {
  const { t } = useTranslation();
  return (
    <div className="requests-picker">
      <p className="v2-sub">{t('requests.pick')}</p>
      {p.sources.map((s) => (
        <button
          key={s.kind}
          type="button"
          className="v2-btn v2-btn-secondary requests-pick"
          onClick={() => p.onPick(s)}
        >
          <span className="requests-kind" data-kind={s.kind} aria-hidden="true">
            <Icon name={KIND_ICON[s.kind]} size={18} />
          </span>
          <span className="requests-pick-words">
            <span className="requests-pick-label">{s.label}</span>
            {s.hint ? <span className="v2-sub">{s.hint}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

const formProps = (sheet: RequestSheet, close: () => void) => ({
  ...sheet,
  open: true,
  onOpenChange: (open: boolean) => (open ? undefined : close()),
  pending: sheet.pending ?? false,
  error: sheet.error ?? null,
});

/** What the drawer holds now: the picker, a kind's form, or nothing. A kind with its own page is a link instead. */
function useDrawer(sources: RequestSource[]) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [opened, setOpened] = useState<Opened>(null);
  const startable = sources.filter((s) => s.canStart);
  const close = () => setOpened(null);
  const pick = (s: RequestSource) => {
    if ('href' in s.start) navigate(s.start.href);
    else setOpened(s.kind);
  };
  const open = () => (startable.length === 1 ? pick(startable[0]!) : setOpened('pick'));
  const chosen = sources.find((s) => s.kind === opened);
  let spec: DrawerSpec | null = null;
  if (opened === 'pick')
    spec = {
      id: 'new-request',
      label: t('requests.new'),
      onClose: close,
      content: <Picker sources={startable} onPick={pick} />,
    };
  else if (chosen && 'sheet' in chosen.start)
    spec = {
      id: `new-${chosen.kind}`,
      label: chosen.start.sheet.title,
      onClose: close,
      content: <Form {...formProps(chosen.start.sheet, close)} />,
    };
  return { spec, open, canStart: startable.length > 0 };
}

/** What waits for the reader's signature; after Approve or Refuse, a line says who has it now. */
function ToSignPanel(p: { sources: RequestSource[]; always: boolean }) {
  const { t } = useTranslation();
  const [done, setDone] = useState<string | null>(null);
  const toSign = merged(p.sources.map((s) => s.toSign));
  if (!toSign.length && !p.always && !done) return null;
  return (
    <>
      {done ? <Notice tone="plan" title={done} /> : null}
      <Panel title={t('requests.toSign.title')} sub={t('requests.toSign.sub')}>
        {toSign.length ? (
          <RequestList rows={toSign} sources={p.sources} showName={() => true} onDone={setDone} />
        ) : (
          <p className="v2-empty-line">
            <Icon name="check" size={18} />
            <span>{t('requests.toSign.none')}</span>
          </p>
        )}
      </Panel>
    </>
  );
}

/** Everything the reader asked for, for themselves or someone else, newest first, with the leave left. */
function MinePanel(p: {
  sources: RequestSource[];
  canStart: boolean;
  myName: string | undefined;
  onNew?: () => void;
  onStart?: () => void;
}) {
  const { t } = useTranslation();
  const mine = merged(p.sources.map((s) => s.mine));
  const hints = p.sources.map((s) => s.summary).filter((h): h is string => Boolean(h));
  const forSomeoneElse = (row: RequestRow) => row.personName !== p.myName;
  return (
    <Panel title={t('requests.mine.title')} sub={hints.join(' · ') || undefined}>
      {mine.length ? (
        <RequestList rows={mine} sources={p.sources} showName={forSomeoneElse} />
      ) : (
        <p className="v2-empty-line">
          <Icon name="inbox" size={18} />
          <span>{p.canStart ? t('requests.mine.none') : t('leave.noPerson')}</span>
          {p.canStart && (p.onStart ?? p.onNew) ? (
            <Button tier="secondary" small onClick={p.onStart ?? p.onNew}>
              {t('requests.new')}
            </Button>
          ) : null}
        </p>
      )}
    </Panel>
  );
}

/**
 * "My requests" (Nimish 1 Jan: leave, travel and expenses are one thing): what waits for me to sign, then everything I
 * asked for, newest first, in one list; one "New request" button asks which kind.
 */
function RequestsBody(p: {
  sources: RequestSource[];
  /** The Floor's own New request button; the Desk puts it in its head row instead. */
  onNew?: () => void;
  /** Opens New request from the empty list's own line (both frames). */
  onStart?: () => void;
  canStart: boolean;
  /** Reached from the Actions board: only what waits for the reader's signature. */
  waitingOnly?: boolean;
}) {
  const { t } = useTranslation();
  const user = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const { sources } = p;
  // A shared floor phone asks for nothing (the server refuses it too): say so, and nothing else.
  if (user?.shared === true || user?.role === 'board')
    return <Notice tone="neutral" title={t('requests.shared')} />;
  if (!sources.some((s) => s.ready || s.failed)) return <Skeleton />;
  return (
    <div className="requests-page">
      {p.canStart && p.onNew ? (
        <PageActions>
          <Button primary onClick={p.onNew}>
            {t('requests.new')}
          </Button>
        </PageActions>
      ) : null}
      {sources.some((s) => s.failed) ? <Notice tone="loss" title={t('requests.failed')} /> : null}
      <ToSignPanel sources={sources} always={p.waitingOnly === true} />
      {p.waitingOnly ? null : (
        <MinePanel
          sources={sources}
          canStart={p.canStart}
          myName={user?.name}
          onNew={p.onNew}
          onStart={p.onStart}
        />
      )}
    </div>
  );
}

/** `/desk/requests`: My requests inside the Desk, reached from Mine and the profile menu (no tab of its own). */
export function DeskRequestsPage(): ReactNode {
  const { t } = useTranslation();
  const sources = useSources();
  const drawer = useDrawer(sources);
  // From the Actions board the signer lands on what waits for them, under Actions, not on their own list.
  const waitingOnly = useSearchParams()[0].get('show') === WAITING_VIEW;
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  // A Floor login (an operator) typing the Desk address gets the same page in its own frame.
  if (role !== undefined && !mayOpenDesk(role))
    return <Navigate to={FLOOR_REQUESTS_PATH} replace />;
  return (
    <DeskFrame
      title={t(waitingOnly ? 'requests.waitingTitle' : 'requests.title')}
      current={waitingOnly ? 'actions' : 'mine'}
      drawer={drawer.spec}
      actions={
        waitingOnly ? (
          <LinkButton href={REQUESTS_PATH} tier="secondary" small>
            {t('requests.allMine')}
          </LinkButton>
        ) : drawer.canStart ? (
          <Button primary small onClick={drawer.open}>
            {t('requests.new')}
          </Button>
        ) : undefined
      }
    >
      <RequestsBody
        sources={sources}
        canStart={drawer.canStart}
        waitingOnly={waitingOnly}
        onStart={drawer.open}
      />
    </DeskFrame>
  );
}

/** `/floor/requests`: the same page for someone who works from the Floor with a login of their own. */
export function FloorRequestsPage(): ReactNode {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const maintenance = useFloorData().data?.maintenance;
  const sources = useSources();
  const drawer = useDrawer(sources);
  return (
    <FloorFrame tabs={{ ...tabsModel(maintenance, pathname, t), current: null }}>
      <FloorPanel title={t('requests.title')} sync={false}>
        <RequestsBody sources={sources} onNew={drawer.open} canStart={drawer.canStart} />
      </FloorPanel>
      <BottomSheet
        open={drawer.spec !== null}
        onOpenChange={(open) => (open ? undefined : drawer.spec?.onClose())}
        title={drawer.spec?.label ?? ''}
      >
        <div className="requests-sheet">{drawer.spec?.content}</div>
      </BottomSheet>
    </FloorFrame>
  );
}
