import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { SectionId } from '../screens/analytics/shell/shell-data.js';
import { EntityShell } from '../screens/v2/entity/EntityShell.js';
import {
  useScreenModel,
  type ScreenKey,
  type ScreenModel,
  type ScreenParams,
} from '../screens/v2/data.js';
import { useNav } from '../screens/v2/nav.js';
import type { NavItem } from '../ui/v2/shell.js';
import { ScreenStates } from '../ui/v2/screen-states.js';
import { previewProvider } from './v2-preview.js';

/**
 * A v2 screen as it will run: the model through the shared seam (`?state=` picks a load state), the kit's load states
 * in the same shell, and the screen itself once the model is ready.
 */
export interface PreviewSpec<K extends ScreenKey> {
  screen: K;
  params: ScreenParams<K>;
  section: SectionId;
  titleKey: MessageKey;
}

export function PreviewScreen<K extends ScreenKey>({
  spec: { screen, params, section, titleKey },
  children,
}: {
  spec: PreviewSpec<K>;
  children: (model: ScreenModel<K>, nav: NavItem[], title: string) => ReactNode;
}) {
  const [search] = useSearchParams();
  const provider = useMemo(() => previewProvider<K>(search.get('state')), [search]);
  const loaded = useScreenModel(screen, params, provider);
  const nav = useNav(section);
  const { t } = useTranslation();
  const title = t(titleKey);
  if (loaded.state !== 'ready' || !loaded.model)
    return (
      <EntityShell nav={nav} title={title}>
        <ScreenStates loaded={loaded}>{() => null}</ScreenStates>
      </EntityShell>
    );
  return children(loaded.model, nav, title);
}
