import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TicketPhoto } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { listPhotos, photosKey, photoUrl, uploadPhoto } from './api.js';
import './photos.css';

const IMAGES = 'image/jpeg,image/png,image/webp';

/**
 * "Take photo" (the phone's camera) and "Choose from gallery" (several at once). Each hands the picked files on.
 */
export function PhotoButtons({
  onFiles,
  disabled = false,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const picked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > 0) onFiles(files);
  };
  return (
    <div className="v2-ticket-buttons">
      <input
        ref={camera}
        type="file"
        hidden
        accept={IMAGES}
        capture="environment"
        aria-label={t('bdReview.photos.take')}
        onChange={picked}
      />
      <input
        ref={gallery}
        type="file"
        hidden
        multiple
        accept={IMAGES}
        aria-label={t('bdReview.photos.choose')}
        onChange={picked}
      />
      <Button disabled={disabled} onClick={() => camera.current?.click()}>
        {t('bdReview.photos.take')}
      </Button>
      <Button disabled={disabled} onClick={() => gallery.current?.click()}>
        {t('bdReview.photos.choose')}
      </Button>
    </div>
  );
}

/** One thumbnail; tapping it opens the photo full size. */
function Thumb({ url, name }: { url: string | undefined; name: string }) {
  const { t } = useTranslation();
  return url ? (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="v2-photo"
      title={t('bdReview.photos.enlarge')}
    >
      <img src={url} alt={name} />
    </a>
  ) : (
    <span className="v2-photo" aria-busy="true" />
  );
}

function StoredThumb({ ticketId, photo }: { ticketId: string; photo: TicketPhoto }) {
  const url = useQuery({
    queryKey: ['ticket-photo', photo.id],
    queryFn: () => photoUrl(ticketId, photo.id),
    staleTime: Infinity,
    gcTime: 60_000,
  });
  useEffect(() => {
    const held = url.data;
    return () => {
      if (held) URL.revokeObjectURL(held);
    };
  }, [url.data]);
  return <Thumb url={url.data} name={photo.name} />;
}

/**
 * A breakdown's photos (Bhaven's review row 83): thumbnails, tap to enlarge; whoever works tickets adds more. Nothing
 * shows to a reader when there are none.
 */
export function TicketPhotos({ ticketId, canAdd }: { ticketId: string; canAdd: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: photosKey(ticketId),
    queryFn: () => listPhotos(ticketId),
    retry: false,
  });
  const add = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) await uploadPhoto(ticketId, file);
    },
    onSettled: () => void client.invalidateQueries({ queryKey: photosKey(ticketId) }),
  });
  const photos = list.data?.photos ?? [];
  if (!canAdd && photos.length === 0) return null;
  return (
    <Panel title={t('bdReview.photos.title')}>
      {photos.length > 0 ? (
        <div className="v2-photos" role="list" aria-label={t('bdReview.photos.title')}>
          {photos.map((photo) => (
            <span role="listitem" key={photo.id}>
              <StoredThumb ticketId={ticketId} photo={photo} />
            </span>
          ))}
        </div>
      ) : (
        <p className="v2-sub">{t('bdReview.photos.none')}</p>
      )}
      {canAdd ? (
        <PhotoButtons disabled={add.isPending} onFiles={(files) => add.mutate(files)} />
      ) : null}
      {add.isPending ? <p className="v2-sub">{t('bdReview.photos.sending')}</p> : null}
      {add.isError ? (
        <p className="v2-sub" role="alert">
          {t('bdReview.photos.failed', { reason: (add.error as Error).message })}
        </p>
      ) : null}
    </Panel>
  );
}

/** Photos picked on a form before its breakdown is saved: shown small, each can be taken off; they go up on save. */
export function PendingPhotos({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const { t } = useTranslation();
  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  return (
    <section className="v2-card v2-pad v2-stack v2-ticket-gap">
      <h2 className="v2-h2">{t('bdReview.photos.title')}</h2>
      {files.length > 0 ? (
        <div className="v2-photos" role="list" aria-label={t('bdReview.photos.title')}>
          {files.map((file, index) => (
            <span role="listitem" key={`${file.name}-${index}`} className="v2-stack">
              <Thumb url={urls[index]} name={file.name} />
              <Button onClick={() => onChange(files.filter((_, i) => i !== index))}>
                {t('bdReview.photos.remove')}
              </Button>
            </span>
          ))}
        </div>
      ) : (
        <p className="v2-sub">{t('bdReview.photos.none')}</p>
      )}
      <PhotoButtons onFiles={(more) => onChange([...files, ...more])} />
    </section>
  );
}
