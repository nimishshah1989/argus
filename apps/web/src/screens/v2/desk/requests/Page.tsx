/* eslint-disable i18next/no-literal-string -- routes and ids only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { getMe } from '../../../../api.js';
import { useFloorData } from '../../../../faces/floor/use-floor.js';
import { BottomSheet } from '../../../../ui/v2/bottom-sheet.js';
import { Button, PageActions } from '../../../../ui/v2/button.js';
import type { DrawerSpec } from '../../../../ui/v2/drawer.js';
import { FloorPanel } from '../../../../ui/v2/floor-kit.js';
import { Form } from '../../../../ui/v2/form-sheet.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { Panel } from '../../../../ui/v2/panel.js';
import { Skeleton } from '../../../../ui/v2/screen-states.js';
import { tabsModel } from '../../floor/adapter.js';
import { FloorFrame } from '../../floor/View.js';
import { DeskFrame } from '../Frame.js';
import { merged, type RequestRow, type RequestSheet, type RequestSource } from './kinds.js';
import { useRequestSources as useSources } from './sources.js';
import { RequestList } from './RequestList.js';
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
          <span className="requests-pick-label">{s.label}</span>
          {s.hint ? <span className="v2-sub">{s.hint}</span> : null}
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

/**
 * "My requests" (Nimish 1 Jan: leave, travel and expenses are one thing): what waits for me to sign, then everything I
 * asked for, newest first, in one list; one "New request" button asks which kind.
 */
function RequestsBody(p: {
  sources: RequestSource[];
  /** The Floor's own New request button; the Desk puts it in its head row instead. */
  onNew?: () => void;
  canStart: boolean;
}) {
  const { t } = useTranslation();
  const myName = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.name;
  const { sources } = p;
  if (!sources.some((s) => s.ready || s.failed)) return <Skeleton />;
  const toSign = merged(sources.map((s) => s.toSign));
  const mine = merged(sources.map((s) => s.mine));
  const forSomeoneElse = (row: RequestRow) => row.personName !== myName;
  const hints = sources.map((s) => s.hint).filter((h): h is string => Boolean(h));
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
      {toSign.length ? (
        <Panel title={t('requests.toSign.title')} sub={t('requests.toSign.sub')}>
          <RequestList rows={toSign} sources={sources} showName={() => true} />
        </Panel>
      ) : null}
      <Panel title={t('requests.mine.title')} sub={hints.join(' · ') || undefined}>
        {mine.length ? (
          <RequestList rows={mine} sources={sources} showName={forSomeoneElse} />
        ) : (
          <p className="v2-sub">{p.canStart ? t('requests.mine.none') : t('leave.noPerson')}</p>
        )}
      </Panel>
    </div>
  );
}

/** `/desk/requests`: My requests inside the Desk, reached from Mine and the profile menu (no tab of its own). */
export function DeskRequestsPage(): ReactNode {
  const { t } = useTranslation();
  const sources = useSources();
  const drawer = useDrawer(sources);
  return (
    <DeskFrame
      title={t('requests.title')}
      current="mine"
      drawer={drawer.spec}
      actions={
        drawer.canStart ? (
          <Button primary small onClick={drawer.open}>
            {t('requests.new')}
          </Button>
        ) : undefined
      }
    >
      <RequestsBody sources={sources} canStart={drawer.canStart} />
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
    <FloorFrame tabs={tabsModel(maintenance, pathname, t)}>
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
