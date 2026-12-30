/* eslint-disable i18next/no-literal-string -- element ids and input hints only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import {
  Actions,
  FieldLabel,
  FloorNote,
  Line,
  MachineCard,
  TextInput,
} from '../../../ui/v2/floor-kit.js';
import { TakePhoto, WidePhoto, usePreview } from './parts.js';

export interface PhotosPicked {
  code: string;
  type: string;
  machinePhoto: File | null;
  platePhoto: File | null;
}

/**
 * Step 1 (S91): the machine photo, shown wide, and the plate photo. A new machine also takes its code and type here;
 * a machine already on the list shows its code. "Read the plate" saves the machine and both photos, then reads.
 */
export function PhotosStep(p: {
  /** The machine's code when it is already on the list; null for a new one. */
  code: string | null;
  kind: string | null;
  types: readonly string[];
  busy: boolean;
  error: string | null;
  onSend: (picked: PhotosPicked) => void;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [type, setType] = useState('');
  const [machinePhoto, setMachinePhoto] = useState<File | null>(null);
  const [platePhoto, setPlatePhoto] = useState<File | null>(null);
  const ready = (p.code !== null || code.trim() !== '') && !p.busy;
  const send = (withPlate: boolean) =>
    p.onSend({
      code: code.trim(),
      type: type.trim(),
      machinePhoto,
      platePhoto: withPlate ? platePhoto : null,
    });
  return (
    <>
      {p.code !== null ? (
        <MachineCard code={p.code} label={t('machinePhotos.title')} />
      ) : (
        <NewMachine
          kind={p.kind}
          types={p.types}
          code={code}
          type={type}
          setCode={setCode}
          setType={setType}
        />
      )}
      <PhotoBlock
        title={t('machinePhotos.machinePhoto')}
        note={t('machinePhotos.machinePhotoNote')}
        file={machinePhoto}
        busy={p.busy}
        onFile={setMachinePhoto}
      />
      <PhotoBlock
        title={t('machinePhotos.plate')}
        note={t('machinePhotos.plateNote')}
        file={platePhoto}
        busy={p.busy}
        onFile={setPlatePhoto}
      />
      <SendBar
        error={p.error}
        busy={p.busy}
        ready={ready}
        plate={platePhoto !== null}
        send={send}
      />
    </>
  );
}

/** Read the plate (once it is photographed), or go on and type the details; with what went wrong, if anything. */
function SendBar(p: {
  error: string | null;
  busy: boolean;
  ready: boolean;
  plate: boolean;
  send: (withPlate: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {p.error ? <FloorNote tone="loss" title={p.error} /> : null}
      {p.busy ? <Line quiet>{t('machinePhotos.sending')}</Line> : null}
      <Actions>
        <Button primary disabled={!p.ready || !p.plate} onClick={() => p.send(true)}>
          {t('machinePhotos.read')}
        </Button>
        <Button tier="ghost" disabled={!p.ready} onClick={() => p.send(false)}>
          {t('machinePhotos.noPlate')}
        </Button>
      </Actions>
    </>
  );
}

/** One photo: its name, the photo wide once taken, a line on it, and Take photo. */
function PhotoBlock(p: {
  title: string;
  note: string;
  file: File | null;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  const url = usePreview(p.file);
  return (
    <>
      <Line strong>{p.title}</Line>
      {url ? <WidePhoto src={url} name={p.title} /> : null}
      <Line quiet>{p.note}</Line>
      <TakePhoto label={p.title} taken={p.file !== null} disabled={p.busy} onFile={p.onFile} />
    </>
  );
}

function NewMachine(p: {
  kind: string | null;
  types: readonly string[];
  code: string;
  type: string;
  setCode: (code: string) => void;
  setType: (type: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {p.kind ? <Line quiet>{p.kind}</Line> : null}
      <FieldLabel htmlFor="mphoto-code">{t('machinePhotos.code')}</FieldLabel>
      <TextInput
        id="mphoto-code"
        value={p.code}
        autoComplete="off"
        required
        onChange={(event) => p.setCode(event.target.value)}
      />
      <FieldLabel htmlFor="mphoto-type">{t('machinePhotos.type')}</FieldLabel>
      <TextInput
        id="mphoto-type"
        value={p.type}
        list="mphoto-types"
        autoComplete="off"
        onChange={(event) => p.setType(event.target.value)}
      />
      <datalist id="mphoto-types">
        {p.types.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
    </>
  );
}
