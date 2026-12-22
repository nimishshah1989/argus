import { MoneyMattersView } from '../screens/v2/money-matters/View.js';
import { PreviewScreen, type PreviewSpec } from './v2-preview-screen.js';

const SPEC: PreviewSpec<'money-matters'> = {
  screen: 'money-matters',
  params: {},
  section: 'people',
  titleKey: 'analytics.screen.money-matters',
};

/** The v2 Money Matters as it will run: the model through the shared seam, the load states from the kit in the same shell. */
export default function V2MoneyMattersView() {
  return (
    <PreviewScreen spec={SPEC}>
      {(model, nav, title) => <MoneyMattersView model={model} nav={nav} title={title} />}
    </PreviewScreen>
  );
}
