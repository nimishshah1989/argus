import { FIRST_FIGURES, MoreFigures } from '../printed-page/more-figures.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { PageBody } from '../printed-page/PageBody.js';
import type { PrintedPageModel } from '../printed-page/page-model.js';

/** The page the engine printed, in the v2 look: see `PageBody`. Past four figures, the rest fold under Show detail. */
export function CategoryCellView({
  model,
  nav,
  title,
}: {
  model: PrintedPageModel;
  nav: NavItem[];
  title: string;
}) {
  return (
    <PageBody
      model={{ ...model, figures: model.figures.slice(0, FIRST_FIGURES) }}
      nav={nav}
      title={title}
      after={<MoreFigures figures={model.figures} />}
    />
  );
}
