/* eslint-disable i18next/no-literal-string -- screen keys and catalogue keys, not copy */
import { readsAnalytics } from '../roles.js';
import { oemModel } from '../screens/v2/oem/adapter.js';
import { OemView } from '../screens/v2/oem/View.js';
import { MachinesScreen } from './v2-machines-screen.js';

/** The gallery saves nothing: a short wait, then the sheet closes as after a real save. */
const pretendSave = () => new Promise<void>((resolve) => setTimeout(resolve, 300));

/**
 * The v2 OEM analytics as the engine prints it: the platform's OEM page with each breakdown's decided cause and its
 * ticket. A supervisor, head, plant head or admin (the default `head`) gets a cause button per breakdown; `&role=op`
 * shows the causes as text. No rupee for anyone (ADR 0051).
 */
export default function V2OemView() {
  return (
    <MachinesScreen
      screen="oem"
      title="v2m.title.oem"
      build={(reply, t, viewer) => oemModel(reply, t, { mayDecide: readsAnalytics(viewer.role) })}
    >
      {(model, shell) => <OemView model={model} {...shell} onDecide={pretendSave} />}
    </MachinesScreen>
  );
}
