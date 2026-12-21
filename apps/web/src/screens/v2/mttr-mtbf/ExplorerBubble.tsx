import { useTranslation } from 'react-i18next';

import { Bubble } from '../dashboard/BubbleChart.js';
import { useScreenModel } from '../data.js';

const REGISTER_PAGE = 'machines';

/**
 * The register's breakdowns-against-hours chart (Bhaven's review row 85): moved off the Machines register onto the
 * Breakdown explorer, unchanged (its filters, hover, legend and press on a machine), read from the register's own
 * model, with a line saying the years picked above do not change it. While it loads, or when the plant has too few machines that broke down to plot, nothing is drawn.
 */
export function ExplorerBubble() {
  const { t } = useTranslation();
  const { model } = useScreenModel('machines-register', {});
  const pages = model?.pages ?? [];
  const page = pages.find((p) => p.id === REGISTER_PAGE) ?? pages[0];
  const bubble = page?.glance?.bubble;
  if (!bubble) return null;
  return (
    <Bubble
      title={bubble.title}
      sub={t('review.explorer.bubbleSub')}
      aria={bubble.aria}
      bubble={bubble.model}
    />
  );
}
