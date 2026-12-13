import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { EntityShell } from '../screens/v2/entity/EntityShell.js';
import { useScreenModel } from '../screens/v2/data.js';
import { ExplorerView } from '../screens/v2/mttr-mtbf/ExplorerView.js';
import { PRESETS, type Preset } from '../screens/v2/mttr-mtbf/model.js';
import { useNav } from '../screens/v2/nav.js';
import { ScreenStates } from '../ui/v2/screen-states.js';
import { previewProvider } from './v2-preview.js';

const presetOf = (value: string | null): Preset =>
  value !== null && Object.hasOwn(PRESETS, value) ? (value as Preset) : 'mttr-mtbf';

/**
 * The Breakdown explorer as it will run: the model through the shared seam, the load states from the kit in the same
 * shell. `&preset=bd-pm|category-cell|shift-kpis` opens it as the merged screen's route does.
 */
export default function V2MttrMtbfView() {
  const [params] = useSearchParams();
  const provider = useMemo(() => previewProvider<'mttr-mtbf'>(params.get('state')), [params]);
  const loaded = useScreenModel('mttr-mtbf', {}, provider);
  const nav = useNav('reliability');
  const { t } = useTranslation();
  const title = t('v2r.mm.title');
  if (loaded.state !== 'ready' || !loaded.model)
    return (
      <EntityShell nav={nav} title={title}>
        <ScreenStates loaded={loaded}>{() => null}</ScreenStates>
      </EntityShell>
    );
  return (
    <ExplorerView
      model={loaded.model}
      nav={nav}
      title={title}
      // eslint-disable-next-line i18next/no-literal-string -- a URL parameter name, not a word
      preset={presetOf(params.get('preset'))}
    />
  );
}
