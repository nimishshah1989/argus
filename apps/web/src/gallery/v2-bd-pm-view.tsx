import { BdPmView } from '../screens/v2/bd-pm/View.js';
import { PreviewScreen, type PreviewSpec } from './v2-preview-screen.js';

const SPEC: PreviewSpec<'bd-pm'> = {
  screen: 'bd-pm',
  params: {},
  section: 'problems',
  titleKey: 'v2r.bd.title',
};

/** The v2 bd-pm screen as it will run: the model through the shared seam, the load states from the kit in the same shell. */
export default function V2BdPmView() {
  return (
    <PreviewScreen spec={SPEC}>
      {(model, nav, title) => <BdPmView model={model} nav={nav} title={title} />}
    </PreviewScreen>
  );
}
