import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Attachment } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import * as api from './api.js';
import { clientKey } from './model.js';

/** A photo is made smaller on the phone before it goes up: the longest side at most this many pixels. */
const LONGEST_SIDE = 1600;
const JPEG = 'image/jpeg';
const QUALITY = 0.82;
const ACCEPT = 'image/jpeg,image/png,image/webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx';
const PHOTO = /^image\/(jpeg|png|webp)$/;

/** A camera photo shrunk to a JPEG; anything else, or a photo the browser cannot draw, goes as it is. */
export async function prepare(file: File): Promise<{ blob: Blob; name: string }> {
  if (!PHOTO.test(file.type) || typeof createImageBitmap !== 'function')
    return { blob: file, name: file.name };
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, JPEG, QUALITY));
    return blob && blob.size < file.size
      ? { blob, name: file.name.replace(/\.[^.]*$/, '') + '.jpg' }
      : { blob: file, name: file.name };
  } catch {
    return { blob: file, name: file.name };
  }
}

/** The paper-clip: choose a photo or a file, and it is sent as a message of its own. */
export function AttachButton({ id }: { id: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const send = useMutation({
    mutationFn: async (file: File) => {
      setName(file.name);
      const ready = await prepare(file);
      return api.upload(id, ready.blob, { name: ready.name, key: clientKey() });
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['chat'] }),
  });
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={ACCEPT}
        aria-label={t('chat.attach')}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) send.mutate(file);
        }}
      />
      <Button disabled={send.isPending} onClick={() => input.current?.click()}>
        {t('chat.attach')}
      </Button>
      {send.isPending ? <p className="v2-sub">{t('chat.attach.sending', { name })}</p> : null}
      {send.isError ? (
        <p className="v2-sub" role="alert">
          {t('chat.attach.failed', { name, reason: (send.error as Error).message })}{' '}
          {t('chat.attach.hint')}
        </p>
      ) : null}
    </>
  );
}

function Photo({ id, file }: { id: string; file: Attachment }) {
  const { t } = useTranslation();
  const url = useQuery({
    queryKey: api.fileKey(file.id),
    queryFn: () => api.photoUrl(id, file.id),
    staleTime: Infinity,
    gcTime: 60_000,
  });
  useEffect(() => {
    const held = url.data;
    return () => {
      if (held) URL.revokeObjectURL(held);
    };
  }, [url.data]);
  return url.data ? (
    <a href={url.data} target="_blank" rel="noreferrer" className="v2-chat-photo">
      <img src={url.data} alt={file.name || t('chat.attach.photo')} />
    </a>
  ) : (
    <span className="v2-chat-photo" aria-busy="true" />
  );
}

/** What a message carries: photos shown small, documents as a named button that saves the file. */
export function Attachments({ id, files }: { id: string; files: Attachment[] }) {
  const { t } = useTranslation();
  return (
    <span className="v2-chat-files">
      {files.map((file) =>
        file.kind === 'photo' ? (
          <Photo key={file.id} id={id} file={file} />
        ) : (
          <button
            key={file.id}
            type="button"
            className="v2-chat-doc"
            aria-label={t('chat.attach.open', { name: file.name })}
            onClick={() => void api.saveFile(id, file.id, file.name)}
          >
            <span>{file.name}</span>
            <span className="v2-sub">
              {t('chat.attach.size', { size: Math.max(1, Math.round(file.size / 1024)) })}
            </span>
          </button>
        ),
      )}
    </span>
  );
}
