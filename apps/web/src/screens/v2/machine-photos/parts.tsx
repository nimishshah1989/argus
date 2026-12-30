import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';

const IMAGES = 'image/jpeg,image/png,image/webp';

/** A photo shown wide; a tap opens it full screen and another tap closes it (coordinator's notes 2 and 6). */
export function WidePhoto({
  src,
  name,
  sticky = false,
}: {
  src: string;
  name: string;
  sticky?: boolean;
}) {
  const { t } = useTranslation();
  const [big, setBig] = useState(false);
  const photo = (
    <button
      type="button"
      className="v2-mphoto-wide"
      aria-label={`${name}. ${t('machinePhotos.enlarge')}`}
      onClick={() => setBig(true)}
    >
      <img src={src} alt={name} />
    </button>
  );
  return (
    <>
      {sticky ? <div className="v2-mphoto-sticky">{photo}</div> : photo}
      {big ? (
        <button
          type="button"
          className="v2-mphoto-big"
          aria-label={t('machinePhotos.shrink')}
          onClick={() => setBig(false)}
        >
          <img src={src} alt={name} />
        </button>
      ) : null}
    </>
  );
}

/** A local preview of a picked photo, let go when it changes or the step closes. */
export function usePreview(file: File | null): string | null {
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

/** "Take photo" opens the phone's camera (a laptop picks a file); once taken, it reads "Take again". */
export function TakePhoto(p: {
  label: string;
  taken: boolean;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGES}
        capture="environment"
        aria-label={p.label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) p.onFile(file);
        }}
      />
      <Button tier="secondary" disabled={p.disabled} onClick={() => input.current?.click()}>
        {p.taken ? t('machinePhotos.retake') : t('machinePhotos.take')}
      </Button>
    </>
  );
}

/**
 * One value in the one card (coordinator's notes 1, 3 and 5): a tick, the label small, the value large and typed over
 * to correct it, and under it why it is in doubt or where it was found.
 */
export function ValueRow(p: {
  id: string;
  label: string;
  value: string;
  ticked: boolean;
  placeholder?: string;
  onTick: (on: boolean) => void;
  onValue: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <li className="v2-mphoto-row">
      <input
        type="checkbox"
        aria-label={p.label}
        checked={p.ticked}
        disabled={p.value.trim() === ''}
        onChange={(event) => p.onTick(event.target.checked)}
      />
      <span className="v2-mphoto-field">
        <label className="v2-mphoto-label" htmlFor={p.id}>
          {p.label}
        </label>
        <input
          id={p.id}
          className="v2-mphoto-value"
          value={p.value}
          placeholder={p.placeholder}
          autoComplete="off"
          onChange={(event) => p.onValue(event.target.value)}
        />
        {p.children}
      </span>
    </li>
  );
}
