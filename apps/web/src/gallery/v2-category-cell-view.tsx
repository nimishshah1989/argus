import { CategoryCellView } from '../screens/v2/category-cell/View.js';
import { PreviewScreen, type PreviewSpec } from './v2-preview-screen.js';

const SPEC: PreviewSpec<'category-cell'> = {
  screen: 'category-cell',
  params: {},
  section: 'problems',
  titleKey: 'v2r.cc.title',
};

/** The v2 category-cell screen as it will run: the model through the shared seam, the load states from the kit in the same shell. */
export default function V2CategoryCellView() {
  return (
    <PreviewScreen spec={SPEC}>
      {(model, nav, title) => <CategoryCellView model={model} nav={nav} title={title} />}
    </PreviewScreen>
  );
}
