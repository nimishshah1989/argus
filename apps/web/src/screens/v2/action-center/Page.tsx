/* eslint-disable i18next/no-literal-string -- icon names and route constants only; every visible word goes through t() */
import { useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMe } from '../../../api.js';
import { personKey } from '../../../data/index.js';
import { Icon } from '../../../ui/v2/icons.js';
import type { EntityRef } from '../../../ui/v2/entity-chip.js';
import { SavedCopyNotice, ScreenStates, type Loaded } from '../../../ui/v2/screen-states.js';
import { ACTION_CENTER_PATH } from '../../analytics/groups.js';
import { ChromeContext, EntityShell, WhoContext, type LocalEntity } from '../entity/EntityShell.js';
import { DestinationScope } from '../live-frame.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { useScreenModel } from '../data.js';
import { TodayInbox } from '../dashboard/MovedFromToday.js';
import { WaitingApprovals } from '../approvals/Panel.js';
import type { ActionCenterModel } from './model.js';
import { rereadThen, useRefresh } from './refresh.js';
import { ActionCenterView } from './View.js';
import { useNudgeWrites } from './writes.js';

/**
 * What the page shows while the next read is on its way or has failed on the connection: the last answer, for the
 * person it was read for and nobody else, as v1 kept its data while it refetched. A refusal or an empty answer is
 * never covered by an old one.
 */
function useKept(loaded: Loaded<ActionCenterModel>): ActionCenterModel | undefined {
  const last = useRef<{ who: string; model: ActionCenterModel }>(undefined);
  if (loaded.state === 'ready' && loaded.model)
    last.current = { who: personKey(), model: loaded.model };
  const mine = last.current?.who === personKey() ? last.current.model : undefined;
  const holds =
    loaded.state === 'loading' || loaded.state === 'offline' || loaded.state === 'error';
  return loaded.model ?? (holds ? mine : undefined);
}

/**
 * A nudge's drawer while the board has not arrived (a reload with `?drawer=decision:<id>`): the board's own state in the
 * drawer, not the entity port's "not found", which would flash before the nudge is there to open.
 */
function waiting(
  ref: EntityRef,
  loaded: Loaded<ActionCenterModel>,
  label: string,
): LocalEntity | null {
  if (ref.kind !== 'decision') return null;
  return {
    label,
    content: <ScreenStates loaded={loaded}>{() => null}</ScreenStates>,
  };
}

/** The refusal in v1's words, in the status line it always was. */
function Refused() {
  const { t } = useTranslation();
  return (
    <div className="v2-states v2-state-box" data-state="refused" role="status">
      <span className="v2-seg-risk">
        <Icon name="alert" size={24} />
      </span>
      <p>{t('analytics.actionCenter.refused')}</p>
    </div>
  );
}

/**
 * The Action Center at `/analytics/today/action-center`: the board v1 read, the same four writes, the same refresh every
 * 30 seconds. While a refresh is on its way, or failed on the connection, the last answer stays; a write reads again.
 */
export function ActionCenterPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useNav('today', role);
  const loaded = useScreenModel('action-center', {});
  useRefresh(loaded.retry);
  const acts = useNudgeWrites(() => rereadThen(client, loaded.retry));
  const model = useKept(loaded);
  const title = t('analytics.screen.action-center');
  const stale = loaded.state === 'offline' || loaded.state === 'error';
  const chrome = (
    <>
      <QuestionTabs pathname={ACTION_CENTER_PATH} />
      {model && stale ? <SavedCopyNotice text={t('v2a.saved')} /> : null}
    </>
  );
  return (
    <DestinationScope screen="action-center">
      {/* The header's links read the login from here: without it a refused login would see the Data checklist pill. */}
      <WhoContext.Provider value={{ role, section: 'today', recordsToFix: null }}>
        <ChromeContext.Provider value={chrome}>
          {model ? (
            <ActionCenterView
              model={model}
              nav={nav}
              title={title}
              after={
                <>
                  <WaitingApprovals />
                  <TodayInbox />
                </>
              }
              {...acts}
            />
          ) : (
            <EntityShell
              nav={nav}
              title={title}
              local={(ref) => waiting(ref, loaded, t('common.loading'))}
            >
              {loaded.state === 'refused' ? (
                <Refused />
              ) : (
                <ScreenStates loaded={loaded} emptyText={t('analytics.actionCenter.emptyOpen')}>
                  {() => null}
                </ScreenStates>
              )}
            </EntityShell>
          )}
        </ChromeContext.Provider>
      </WhoContext.Provider>
    </DestinationScope>
  );
}
