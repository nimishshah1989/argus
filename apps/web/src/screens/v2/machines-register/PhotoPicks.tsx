import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import {
  PHOTO_SLOTS,
  shrunkSize,
  type PhotoSlot,
  type PickedPhotos,
} from './add-machine-photos.js';

const IMAGES = 'image/jpeg,image/png,image/webp';

/** A local preview of a picked photo, let go when it changes or the form closes. */
function usePreview(file: File | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return undefined;
    }
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url;
}

/**
 * A phone photo made small enough to send: its long side to 2,000 px, as a JPEG, under the given name. A browser that
 * cannot draw the photo sends it as it is, renamed; the server refuses one that is too large, in words.
 */
export async function shrinkPhoto(file: File, name: string): Promise<File> {
  const named = new File([file], `${name}${/\.[a-z0-9]+$/i.exec(file.name)?.[0] ?? ''}`, {
    type: file.type,
  });
  if (typeof createImageBitmap !== 'function') return named;
  try {
    const bitmap = await createImageBitmap(file);
    const size = shrunkSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob ? new File([blob], `${name}.jpg`, { type: 'image/jpeg' }) : named;
  } catch {
    return named;
  }
}

/** One photo: its name and a line on it, a small preview once picked, Add photo (or Change and Remove). */
function PhotoPick(p: {
  slot: PhotoSlot;
  file: File | null | undefined;
  disabled: boolean;
  onFile: (file: File | null) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const url = usePreview(p.file);
  const label = t(`review.addMachine.photo.${p.slot}`);
  return (
    <div className="add-machine-photo">
      <div className="add-machine-photo-head">
        <span className="v2-h3">{label}</span>
        <span className="v2-sub">{t(`review.addMachine.photo.${p.slot}Note`)}</span>
      </div>
      {url ? <img className="add-machine-photo-preview" src={url} alt={label} /> : null}
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGES}
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) p.onFile(file);
        }}
      />
      <div className="add-machine-photo-actions">
        <Button tier="secondary" small disabled={p.disabled} onClick={() => input.current?.click()}>
          {p.file ? t('review.addMachine.photo.change') : t('review.addMachine.photo.add')}
        </Button>
        {p.file ? (
          <Button tier="ghost" small disabled={p.disabled} onClick={() => p.onFile(null)}>
            {t('review.addMachine.photo.remove')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The two optional photos under Add machine's fields (ADR 0410). */
export function PhotoPicks(p: {
  photos: PickedPhotos;
  disabled: boolean;
  onChange: (photos: PickedPhotos) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="add-machine-photos">
      <legend className="v2-h3">{t('review.addMachine.photo.title')}</legend>
      <p className="v2-sub">{t('review.addMachine.photo.sub')}</p>
      <div className="add-machine-photo-pair">
        {PHOTO_SLOTS.map((slot) => (
          <PhotoPick
            key={slot}
            slot={slot}
            file={p.photos[slot]}
            disabled={p.disabled}
            onFile={(file) => p.onChange({ ...p.photos, [slot]: file })}
          />
        ))}
      </div>
    </fieldset>
  );
}
