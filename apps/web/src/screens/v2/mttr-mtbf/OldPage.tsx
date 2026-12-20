import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../../ui/v2/segmented.js';
import { PrintedPart } from './AllNumbers.js';
import type { ExplorerModel } from './explorer.js';
import type { Preset } from './model.js';
import {
  asCcPart,
  asMttrView,
  ccPart,
  MTTR_VIEWS,
  mttrView,
  PART_PARAM,
  VIEW_PARAM,
  type MttrView,
} from './old-pages.js';

/** The explorer items' catalogue names (`review.explorer.item.*`). */
const ITEM_BD = 'bdPm';
const ITEM_MTTR = 'mttr';

/**
 * The old tool's page behind an explorer item (Bhaven's review rows 60–62), at the top of the explorer, open: BD %
 * and PM split (a1); Category analysis or Cell analysis (a2, split by `part`); MTTR and MTBF (a3) with its four
 * views by `table`. The explorer's own layers follow it unchanged.
 */
export function OldPage({
  numbers,
  preset,
}: {
  numbers: ExplorerModel['numbers'];
  preset: Preset;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  // Its own name, so it never reads as the same part folded in All the numbers below.
  const titled = (item: string) =>
    t('review.explorer.oldTitle', { page: t(`review.explorer.item.${item}`) });
  const bdTitle = titled(ITEM_BD);
  const mttrTitle = titled(ITEM_MTTR);
  if (preset === 'bd-pm' && numbers.bd)
    return <PrintedPart title={bdTitle} model={numbers.bd} takeaways={numbers.bd.takeaways} open />;
  if (preset === 'category-cell' && numbers.cc) {
    const part = asCcPart(params.get(PART_PARAM));
    return <PrintedPart title={titled(part)} model={ccPart(numbers.cc, part)} open />;
  }
  if (preset === 'mttr-mtbf' && numbers.mttr) {
    const view = asMttrView(params.get(VIEW_PARAM));
    const choose = (next: MttrView) => {
      const after = new URLSearchParams(params);
      after.set(VIEW_PARAM, next);
      setParams(after, { replace: true });
    };
    return (
      <>
        <Segmented
          label={t('review.explorer.views')}
          options={MTTR_VIEWS.map((key) => ({ key, label: t(`review.explorer.view.${key}`) }))}
          value={view}
          onChange={choose}
        />
        <PrintedPart title={mttrTitle} model={mttrView(numbers.mttr, view)} open />
      </>
    );
  }
  return null;
}
