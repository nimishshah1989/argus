import type { MessageKey } from '@uptimo/shared/i18n';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/v2/icons.js';
import { ScreenStates, type Loaded } from '../../ui/v2/screen-states.js';

/**
 * What fills a machine page, said when the page has nothing to draw yet (a new company with no machines, 29 Dec
 * empty-company walk): the usual state line stays first, then one line on what the page shows and what fills it, and
 * the page's first step when it has one. Keyed by the screen's model, so the pages keep one config each.
 */
export const EMPTY_HINT: Readonly<Record<string, MessageKey>> = {
  'machines-register': 'v2m.hint.register',
  energy: 'v2m.hint.energy',
  age: 'v2m.hint.age',
  compare: 'v2m.hint.compare',
};

/** The states as the kit draws them, except "nothing yet" and "not computed yet", which carry the page's hint inside the same box. */
export function HintedStates<M>({
  loaded,
  hint,
  emptyText,
  action,
}: {
  loaded: Loaded<M>;
  hint?: MessageKey;
  emptyText?: string;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  const waiting = loaded.state === 'empty' || loaded.state === 'notComputed';
  if (!hint || !waiting)
    return (
      <ScreenStates loaded={loaded} emptyText={emptyText}>
        {() => null}
      </ScreenStates>
    );
  const empty = loaded.state === 'empty';
  const icon = empty ? 'inbox' : 'clock';
  return (
    <div
      className="v2-states v2-state-box"
      data-state={empty ? 'empty' : 'not-computed'}
      role="status"
    >
      <span className="v2-sub">
        <Icon name={icon} size={24} />
      </span>
      <p>{empty ? (emptyText ?? t('analytics.state.empty')) : t('analytics.notComputed')}</p>
      <p className="v2-sub">{t(hint)}</p>
      {action}
    </div>
  );
}
