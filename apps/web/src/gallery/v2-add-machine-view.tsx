/* eslint-disable i18next/no-literal-string -- made-up kinds and places, not copy */
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Config, Segment } from '../api.js';
import { KindForm } from '../screens/v2/machines-register/AddMachine.js';
import '../ui/v2/crud.css';

const nothing = () => undefined;
const SEGMENT = { id: 's-cnc', code: 'CNC', name: 'CNC', sort: 1 } as unknown as Segment;
const CONFIG = {
  segments: [SEGMENT],
  machines: [{ segment_id: 's-cnc', category: 'VMC', cell: null }],
  lists: {},
} as unknown as Config;

/** Add machine's CNC form with its two optional photos (ADR 0410): `?view=v2-add-machine`. Saving does nothing here. */
export default function V2AddMachineView() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <div className="v2-app">
        <main className="v2-content v2-crud-form-page">
          <KindForm segment={SEGMENT} config={CONFIG} onSaved={nothing} onBack={nothing} />
        </main>
      </div>
    </QueryClientProvider>
  );
}
