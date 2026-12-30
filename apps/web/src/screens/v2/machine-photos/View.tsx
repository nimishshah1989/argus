/* eslint-disable i18next/no-literal-string -- step names and addresses only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { PhotoReadingReply } from '@uptimo/shared/machine-plate';
import { getConfig, type Config } from '../../../api.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { Actions, FloorPanel, Line, MachineCard } from '../../../ui/v2/floor-kit.js';
import { KindPicker } from '../machines-register/KindPicker.js';
import { findMachine, getReading, readingKey } from './api.js';
import { useFlow, type Machine, type Saved } from './flow.js';
import { OnlineStep } from './OnlineStep.js';
import { PhotosStep } from './PhotosStep.js';
import { PlateStep } from './PlateStep.js';
import '../../../ui/v2/floor.css';
import './machine-photos.css';

/** The address that opens this screen from Settings > Machines: a new machine, or one already on the list. */
export const PHOTOS_PARAM = 'photos';
export const NEW = 'new';
export const photosHref = (machineId: string = NEW) =>
  `/settings/machines?${PHOTOS_PARAM}=${encodeURIComponent(machineId)}`;

const STEP_NO = { kind: 1, photos: 1, plate: 2, online: 3, done: 3 } as const;

function Done(p: { machine: Machine; saved: Saved; again: (() => void) | null }) {
  const { t } = useTranslation();
  return (
    <>
      <MachineCard code={p.machine.code} label={t('machinePhotos.done')} />
      {p.saved.plate > 0 ? (
        <Line>{t('machinePhotos.donePlate', { count: p.saved.plate })}</Line>
      ) : null}
      {p.saved.online > 0 ? (
        <Line>
          {t('machinePhotos.doneOnline', { count: p.saved.online, model: p.saved.model ?? '' })}
        </Line>
      ) : null}
      {p.saved.photos ? <Line quiet>{t('machinePhotos.donePhotos')}</Line> : null}
      <Actions>
        {p.again ? (
          <Button primary onClick={p.again}>
            {t('machinePhotos.next')}
          </Button>
        ) : null}
        <Link
          className={tierClass('secondary')}
          to={`/analytics/machines/${encodeURIComponent(p.machine.id)}`}
        >
          {t('machinePhotos.open')}
        </Link>
        <Link className={tierClass('ghost')} to="/settings/machines">
          {t('machinePhotos.toList')}
        </Link>
      </Actions>
    </>
  );
}

const typesOf = (config: Config | undefined, segmentId: string | null): string[] =>
  [
    ...new Set(
      (config?.machines ?? [])
        .filter((m) => !segmentId || m.segment_id === segmentId)
        .map((m) => (m.category ?? '').trim())
        .filter(Boolean),
    ),
  ].sort();

type Props = { machine: Machine | null; reading: PhotoReadingReply; config: Config | undefined };
type FlowApi = ReturnType<typeof useFlow>;

/** Steps 1 and the kind before it, for a new machine or one on the list. */
function FirstSteps({ p, f }: { p: Props; f: FlowApi }) {
  const segments = [...(p.config?.segments ?? [])].sort((a, b) => a.sort - b.sort);
  const flow = f.flow;
  if (flow.step === 'kind')
    return (
      <KindPicker
        segments={segments}
        onPick={(segmentId) => f.setFlow({ step: 'photos', segmentId })}
      />
    );
  if (flow.step !== 'photos') return null;
  return (
    <PhotosStep
      code={f.machine?.code ?? null}
      kind={segments.find((s) => s.id === flow.segmentId)?.name ?? null}
      types={typesOf(p.config, flow.segmentId)}
      busy={f.busy}
      error={f.error}
      onSend={(picked) => void f.sendPhotos(picked, flow.segmentId)}
    />
  );
}

/** Steps 2 and 3 and the end, once the machine exists. */
function LaterSteps({ p, f, machine }: { p: Props; f: FlowApi; machine: Machine }) {
  const { t } = useTranslation();
  const flow = f.flow;
  const bad = (fields: string[]) =>
    fields
      .map((field) => t('machinePhotos.notNumber', { field: t(`machinePhotos.field.${field}`) }))
      .join(' ');
  if (flow.step === 'plate')
    return (
      <PlateStep
        machineId={machine.id}
        plate={flow.plate}
        fileId={flow.fileId}
        off={flow.off ?? (flow.fileId ? null : p.reading.plate.reason)}
        busy={f.busy}
        error={f.error}
        onSave={(rows) => void f.savePlate(rows, bad)}
        onRetake={() => f.setFlow({ step: 'photos', segmentId: machine.segmentId })}
      />
    );
  if (flow.step === 'online')
    return (
      <OnlineStep
        machineId={machine.id}
        page={flow.page}
        busy={f.busy}
        error={f.error}
        onSave={(rows) => void f.saveOnline(rows, flow.page, flow.make)}
        onSkip={() => f.setFlow({ step: 'done' })}
      />
    );
  if (flow.step === 'done')
    return <Done machine={machine} saved={f.saved} again={p.machine ? null : f.again} />;
  return null;
}

function Steps(p: Props) {
  const { t } = useTranslation();
  const f = useFlow({
    machine: p.machine,
    lookupOn: p.reading.lookup.available,
    failed: (reason) => t('machinePhotos.failed', { reason }),
  });
  const machine = f.machine;
  const title = machine
    ? t('machinePhotos.titleOf', { code: machine.code })
    : t('machinePhotos.title');
  return (
    <FloorPanel
      title={title}
      aside={t('machinePhotos.step', { n: STEP_NO[f.flow.step] })}
      sync={false}
    >
      <FirstSteps p={p} f={f} />
      {machine ? <LaterSteps p={p} f={f} machine={machine} /> : null}
    </FloorPanel>
  );
}

/**
 * Add a machine from photos (S91, ADR 0380), phone first: the machine photo and its details plate; the plate is read
 * and checked value by value; the model is looked up online by its make and model words only; nothing is saved
 * until ticked. `target` is a machine id, or `new`.
 */
export function MachinePhotosView({ target }: { target: string }) {
  const { t } = useTranslation();
  const reading = useQuery({ queryKey: readingKey, queryFn: getReading });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const existing = useQuery({
    queryKey: ['machine-photos', 'machine', target],
    queryFn: () => findMachine(target),
    enabled: target !== NEW,
  });
  if (!reading.data || (target !== NEW && existing.isPending))
    return <Line quiet>{t('machinePhotos.loading')}</Line>;
  const found = existing.data;
  if (target !== NEW && !found) return <Line bad>{t('machinePhotos.missing')}</Line>;
  const machine: Machine | null = found
    ? {
        id: found.id,
        code: found.code,
        make: found.make ?? null,
        model: found.model ?? null,
        segmentId: found.segmentId ?? null,
      }
    : null;
  return (
    <div className="v2-mphoto">
      <Steps machine={machine} reading={reading.data} config={config.data} />
    </div>
  );
}
