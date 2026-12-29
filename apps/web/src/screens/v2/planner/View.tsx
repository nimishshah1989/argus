/* eslint-disable i18next/no-literal-string -- class names, keys and tab ids only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Placement } from '@uptimo/domain/roster';
import { getBrand, getMe } from '../../../api.js';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Notice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { ChecksTab, GapsTab, SmartPlanTab } from './Analysis.js';
import type { ChangeReason } from './api.js';
import { BoardTab } from './Board.js';
import type { Reply } from './model.js';
import { PeopleTab } from './People.js';
import { PlansTab } from './Plans.js';
import { SettingsTab } from './Settings.js';
import { usePlanner, type PlannerState } from './state.js';
import './planner.css';

export const PLANNER_PATH = '/analytics/planner';

/** His seven tabs, in his order. */
export const TABS = ['board', 'smart', 'gaps', 'people', 'checks', 'plans', 'settings'] as const;
type Tab = (typeof TABS)[number];

/** Approved, locked, and what the last change did: the lines above the tabs. */
function Status({ reply, planner }: { reply: Reply; planner: PlannerState }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="v2-planner-filters">
        {reply.approval ? (
          <KeyPill
            text={t('planner.approved', { name: reply.approval.name, by: reply.approval.by ?? '' })}
            tone="gain"
            icon="check"
          />
        ) : (
          <KeyPill text={t('planner.notApproved')} tone="neutral" />
        )}
        {reply.lockedPlan ? (
          <KeyPill text={t('planner.lockedToday', reply.lockedPlan)} tone="decide" />
        ) : null}
        {reply.may.edit ? (
          <Button
            disabled={planner.undoable === 0 || planner.busy}
            onClick={() => void planner.undo()}
          >
            {t('planner.undo', { n: planner.undoable })}
          </Button>
        ) : null}
      </div>
      {planner.refusals ? (
        <Notice
          tone="loss"
          title={t('planner.refused')}
          action={<Button onClick={planner.dismiss}>{t('planner.dismiss')}</Button>}
        >
          <ul>
            {planner.refusals.map((r, i) => {
              const person = reply.people.find((p) => p.id === r.personId)?.name ?? '';
              return <li key={i}>{t(`planner.refusal.${r.problem}`, { person })}</li>;
            })}
          </ul>
        </Notice>
      ) : null}
      {planner.failed ? <Notice tone="loss" title={planner.failed} /> : null}
      {planner.leftOut > 0 ? (
        <Notice tone="risk" title={t('planner.leftOut', { n: planner.leftOut })} />
      ) : null}
    </>
  );
}

function TabBody({ tab, reply, planner }: { tab: Tab; reply: Reply; planner: PlannerState }) {
  const edit = reply.may.edit;
  const replace = (reason: ChangeReason) =>
    edit
      ? (placements: Placement[]) => void planner.change([{ op: 'replace', placements }], reason)
      : null;
  if (tab === 'board')
    return (
      <BoardTab reply={reply} send={edit ? (changes) => void planner.change(changes) : null} />
    );
  if (tab === 'smart') return <SmartPlanTab reply={reply} apply={replace('smart_plan')} />;
  if (tab === 'gaps') return <GapsTab reply={reply} />;
  if (tab === 'people') return <PeopleTab reply={reply} canEdit={edit} />;
  if (tab === 'checks') return <ChecksTab reply={reply} />;
  if (tab === 'plans')
    return <PlansTab reply={reply} apply={replace('rotation')} took={planner.took} />;
  return <SettingsTab reply={reply} />;
}

/** His seven tabs. A plant with no shifts saved opens on Settings, where the planner starts, and stays there. */
function Tabs({ reply, planner }: { reply: Reply; planner: PlannerState }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>(
    reply.shifts.length === 0 && reply.may.settings ? 'settings' : 'board',
  );
  return (
    <>
      <Segmented
        label={t('planner.tabs')}
        options={TABS.map((key) => ({ key, label: t(`planner.tab.${key}`) }))}
        value={tab}
        onChange={setTab}
      />
      <TabBody tab={tab} reply={reply} planner={planner} />
    </>
  );
}

/** The planner inside the page: status, then the tabs. */
export function PlannerView() {
  const { t } = useTranslation();
  const planner = usePlanner();
  const reply = planner.board.data;
  if (planner.board.isError) return <ErrorState onRetry={() => void planner.board.refetch()} />;
  if (!reply) return <Skeleton blocks={4} />;
  return (
    <div className="v2-crud v2-planner">
      <p className="v2-sub">
        {t('planner.lead', {
          positions: t('planner.count.positions', { count: reply.positions.length }),
          people: t('planner.count.people', { count: reply.people.length }),
        })}
      </p>
      {reply.shifts.length === 0 ? <Notice tone="plan" title={t('planner.empty')} /> : null}
      <Status reply={reply} planner={planner} />
      <Tabs reply={reply} planner={planner} />
    </div>
  );
}

/** The route (`/analytics/planner`): the planner in the v2 shell, under "the team" on the rail. */
export function PlannerRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('people', role);
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'people' }}
    >
      <ChromeContext.Provider value={<QuestionTabs pathname={PLANNER_PATH} />}>
        <EntityShell nav={nav} title={t('planner.title')}>
          <PlannerView />
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
