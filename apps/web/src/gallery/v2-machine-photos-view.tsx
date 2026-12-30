/* eslint-disable i18next/no-literal-string -- gallery addresses and made-up pictures, not copy */
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { FloorPanel } from '../ui/v2/floor-kit.js';
import { lookupKey, plateKey } from '../screens/v2/machine-photos/api.js';
import { LOOKUP_FIXTURE, PLATE_FIXTURE } from '../screens/v2/machine-photos/sample.js';
import { OnlineStep } from '../screens/v2/machine-photos/OnlineStep.js';
import { PhotosStep } from '../screens/v2/machine-photos/PhotosStep.js';
import { PlateStep } from '../screens/v2/machine-photos/PlateStep.js';
import '../ui/v2/floor.css';
import '../screens/v2/machine-photos/machine-photos.css';

/** Made-up pictures (named SVG colours, the repo holds no real plate): a plate and a machine. */
const PLATE = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="slategray"/><rect x="60" y="60" width="680" height="380" rx="16" fill="gainsboro" stroke="dimgray" stroke-width="4"/><g font-family="monospace" font-size="34" fill="black"><text x="100" y="130">ACME MACHINE TOOLS</text><text x="100" y="190">MODEL     TL500</text><text x="100" y="240">SER.NO    TL5-21-0417</text><text x="100" y="290">YEAR      2021</text><text x="100" y="340">CNC  FANUC 0i-TF</text><text x="100" y="390">kW 1?   25 kVA</text></g></svg>`;
const plateFile = () => new File([PLATE], 'plate.svg', { type: 'image/svg+xml' });

const MACHINE_ID = '00000000-0000-4000-8000-000000000001';
const FILE_ID = '00000000-0000-4000-8000-000000000002';
const nothing = () => undefined;

function seeded(): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(plateKey(MACHINE_ID, FILE_ID), PLATE_FIXTURE);
  client.setQueryData(lookupKey(MACHINE_ID), LOOKUP_FIXTURE);
  return client;
}

/** Add a machine from photos (S91): `?view=v2-machine-photos&step=1|2|3`, with a made-up plate and lookup. */
export default function V2MachinePhotosView() {
  const [params] = useSearchParams();
  const step = params.get('step') ?? '2';
  const [client] = useState(seeded);
  const [plate] = useState(plateFile);
  return (
    <QueryClientProvider client={client}>
      <div className="v2-app v2-floor">
        <main className="v2-floor-page">
          <div className="v2-mphoto">
            <FloorPanel title="Photos of VTL-07" aside={`Step ${step} of 3`} sync={false}>
              {step === '1' ? (
                <PhotosStep
                  code={null}
                  kind="CNC"
                  types={['VTL', 'VMC']}
                  busy={false}
                  error={null}
                  onSend={nothing}
                />
              ) : step === '2' ? (
                <PlateStep
                  machineId={MACHINE_ID}
                  plate={plate}
                  fileId={FILE_ID}
                  off={null}
                  busy={false}
                  error={null}
                  onSave={nothing}
                  onRetake={nothing}
                />
              ) : (
                <OnlineStep
                  machineId={MACHINE_ID}
                  page={null}
                  busy={false}
                  error={null}
                  onSave={nothing}
                  onSkip={nothing}
                />
              )}
            </FloorPanel>
          </div>
        </main>
      </div>
    </QueryClientProvider>
  );
}
