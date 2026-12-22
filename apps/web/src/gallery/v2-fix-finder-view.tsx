import { FixFinderView } from '../screens/v2/fix-finder/View.js';
import { PreviewScreen, type PreviewSpec } from './v2-preview-screen.js';

const SPEC: PreviewSpec<'fix-finder'> = {
  screen: 'fix-finder',
  params: {},
  section: 'problems',
  titleKey: 'analytics.screen.fix-finder',
};

/** The v2 Fix Finder as a screen will run it: the model through the shared seam, the load states from the kit in the same shell. */
export default function V2FixFinderView() {
  return (
    <PreviewScreen spec={SPEC}>
      {(model, nav, title) => <FixFinderView model={model} nav={nav} title={title} />}
    </PreviewScreen>
  );
}
