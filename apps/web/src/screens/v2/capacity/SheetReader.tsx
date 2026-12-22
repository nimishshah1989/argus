import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type {
  CapacityMachine,
  MachineModelPage,
  ReadSheetReply,
  SheetProposal,
} from '@uptimo/shared/machine-specs';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { uploadFile } from '../machine-files/api.js';
import { modelKeyOf, readSheet } from './api.js';
import { useWords } from './Tables.js';

function UploadSheet({
  machine,
  onUp,
}: {
  machine: CapacityMachine;
  onUp: (fileId: string) => void;
}) {
  const { t } = useWords();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => uploadFile(machine.id, file),
    onSuccess: ({ file }) => onUp(file.id),
  });
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="application/pdf"
        aria-label={t('specs.sheet.upload')}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) upload.mutate(file);
        }}
      />
      <Button tier="tertiary" disabled={upload.isPending} onClick={() => input.current?.click()}>
        {t('specs.sheet.upload')}
      </Button>
      <span className="v2-sub">{t('specs.sheet.uploadTo', { code: machine.code })}</span>
      {upload.isError ? (
        <p role="alert">{t('specs.failed', { reason: (upload.error as Error).message })}</p>
      ) : null}
    </>
  );
}

function Outcome({ result, error }: { result: ReadSheetReply | null; error: Error | null }) {
  const { t } = useWords();
  if (error) return <p role="alert">{t('specs.failed', { reason: error.message })}</p>;
  if (!result) return null;
  if (result.problem) return <p role="status">{t(`specs.problem.${result.problem}`)}</p>;
  return (
    <p role="status">
      {t('specs.sheet.found', { count: result.proposals.length, file: result.fileName })}
    </p>
  );
}

function SheetPicker(p: {
  sheets: MachineModelPage['sheets'];
  fileId: string;
  onPick: (fileId: string) => void;
}) {
  const { t } = useWords();
  if (p.sheets.length === 0) return <p className="v2-sub">{t('specs.sheet.none')}</p>;
  return (
    <SelectField
      label={t('specs.sheet.pick')}
      all={t('specs.sheet.choose')}
      value={p.fileId}
      options={p.sheets.map((s) => ({ key: s.fileId, label: `${s.name} · ${s.machineCode}` }))}
      onChange={p.onPick}
    />
  );
}

/**
 * Read the maker's sheet (ADR 0280): a PDF kept on one of the model's machines, read on the server for values to tick.
 * A new sheet is kept on the model's first machine, with that machine's other documents.
 */
export function SheetReader({
  page,
  keyOfModel,
  onRead,
}: {
  page: MachineModelPage;
  keyOfModel: string;
  onRead: (proposals: SheetProposal[], fileName: string) => void;
}) {
  const { t } = useWords();
  const client = useQueryClient();
  const [fileId, setFileId] = useState(page.sheets[0]?.fileId ?? '');
  const [result, setResult] = useState<ReadSheetReply | null>(null);
  const first = page.machines[0];
  const read = useMutation({
    mutationFn: () => {
      const sheet = page.sheets.find((s) => s.fileId === fileId)!;
      return readSheet(keyOfModel, sheet.machineId, sheet.fileId);
    },
    onSuccess: (reply) => {
      setResult(reply);
      if (reply.proposals.length > 0) onRead(reply.proposals, reply.fileName);
    },
  });
  const uploaded = (id: string) => {
    setFileId(id);
    void client.invalidateQueries({ queryKey: modelKeyOf(keyOfModel) });
  };
  return (
    <Panel title={t('specs.sheet.title')} sub={t('specs.sheet.sub')}>
      <div className="v2-crud-form">
        <SheetPicker sheets={page.sheets} fileId={fileId} onPick={setFileId} />
        <div className="v2-crud-actions">
          {page.sheets.length > 0 ? (
            <Button
              tier="secondary"
              disabled={fileId === '' || read.isPending}
              onClick={() => read.mutate()}
            >
              {read.isPending ? t('specs.sheet.reading') : t('specs.sheet.read')}
            </Button>
          ) : null}
          {first ? <UploadSheet machine={first} onUp={uploaded} /> : null}
        </div>
        <Outcome result={result} error={read.error as Error | null} />
      </div>
    </Panel>
  );
}
