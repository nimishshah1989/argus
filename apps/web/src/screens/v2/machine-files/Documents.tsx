import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MachineFile } from '@uptimo/shared';
import { plantDay } from '../../../ui/v2/format.js';
import { Button } from '../../../ui/v2/button.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import type { Translate } from '../figures/read.js';
import { commonWords } from '../figures/words.js';
import * as api from './api.js';
import { CONFIRM, filesTable, OPEN, REMOVE, SAVE } from './model.js';

/** What the picker offers: photos, PDF and the Office files the server reads (ADR 0222). */
const ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
].join(',');

function useT(): Translate {
  const { t: i18n } = useTranslation();
  return (key, values) => (values ? i18n(key, values) : i18n(key));
}

function useDay() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (iso: string) => {
    if (i18n.language !== 'en') return format.format(new Date(iso));
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return plantDay(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  };
}

function Upload({ machineId }: { machineId: string }) {
  const t = useT();
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const send = useMutation({
    mutationFn: (file: File) => {
      setName(file.name);
      return api.uploadFile(machineId, file);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: api.filesKey(machineId) }),
  });
  return (
    <div className="v2-stack v2-gap-8">
      <input
        ref={input}
        type="file"
        hidden
        accept={ACCEPT}
        aria-label={t('review.files.upload')}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) send.mutate(file);
        }}
      />
      <Button primary disabled={send.isPending} onClick={() => input.current?.click()}>
        {t('review.files.upload')}
      </Button>
      {send.isPending ? <p className="v2-sub">{t('review.files.sending', { name })}</p> : null}
      {send.isError ? (
        <p className="v2-sub" role="alert">
          {t('review.files.failed', { name, reason: (send.error as Error).message })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Documents on a machine (Bhaven's review row 84): manuals, drawings, certificates and photos, kept on the server
 * against the machine and opened on the Desk or a phone. Tapping a name opens it; the head and admin can remove one.
 */
export function MachineDocuments({ machineId }: { machineId: string }) {
  const t = useT();
  const day = useDay();
  const client = useQueryClient();
  const [asking, setAsking] = useState<string | null>(null);
  const reply = useQuery({
    queryKey: api.filesKey(machineId),
    queryFn: () => api.listFiles(machineId),
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (fileId: string) => api.removeFile(machineId, fileId),
    onSuccess: () => {
      setAsking(null);
      void client.invalidateQueries({ queryKey: api.filesKey(machineId) });
    },
  });
  if (!reply.data) return null;
  const { files, may } = reply.data;
  const find = (id: string): MachineFile | undefined => files.find((f) => f.id === id);
  const act = (action: string) => {
    const id = action.slice(action.indexOf(':') + 1);
    const file = find(id);
    if (!file) return;
    if (action.startsWith(OPEN)) void api.openFile(machineId, file);
    else if (action.startsWith(SAVE)) void api.saveFile(machineId, file);
    else if (action.startsWith(REMOVE)) setAsking(id);
    else if (action.startsWith(CONFIRM)) remove.mutate(id);
  };
  const table = filesTable(reply.data, { t, c: commonWords(t), day, asking });
  return (
    <Panel
      title={t('review.files.title')}
      sub={t('review.files.sub')}
      aside={may.add ? <Upload machineId={machineId} /> : null}
    >
      {files.length === 0 ? (
        <p className="v2-sub">{t('review.files.none')}</p>
      ) : (
        <EngineTable table={table} onAction={act} headed />
      )}
      {remove.isError ? (
        <p className="v2-sub" role="alert">
          {t('review.files.removeFailed', { reason: (remove.error as Error).message })}
        </p>
      ) : null}
    </Panel>
  );
}
