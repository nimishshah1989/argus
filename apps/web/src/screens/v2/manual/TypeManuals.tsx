import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { modelKey } from '@uptimo/shared/machine-specs';
import { MANUAL_KINDS, type ManualKind } from '@uptimo/shared/manual-library';
import type { Manual } from '@uptimo/shared/manuals';
import { getMe } from '../../../api.js';
import { ApiError, holds } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { machineManuals, uploadManual } from './api.js';
import { fitsModels, readingState } from './settings-model.js';
import './manual.css';

/**
 * Settings > Machines, a type's step (ADR 0166, S92): the manuals that fit the models of the machines on the step,
 * and Upload. Everything else about one manual (page check, plant words, hidden rows) is on its own page.
 */
export function TypeManuals({ models }: { models: readonly string[] }) {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  return holds(role, 'manuals.manage') ? <Manuals models={models} /> : null;
}

function Manuals({ models }: { models: readonly string[] }) {
  const { t } = useTranslation();
  const keys = [...new Set(models.map(modelKey))].filter((k) => k !== '');
  const list = useQuery({
    queryKey: ['manuals'],
    queryFn: () => machineManuals(),
    refetchInterval: (q) => (q.state.data?.some((m) => m.status === 'reading') ? 5000 : false),
  });
  const [adding, setAdding] = useState(false);
  const shown = (list.data ?? []).filter((m) => fitsModels(m, keys));
  const names = [...new Set(models.filter((m) => m.trim() !== ''))];
  return (
    <Panel
      title={t('manual.set.heading')}
      sub={names.length > 0 ? t('manual.set.for', { models: names.join(', ') }) : undefined}
      aside={
        <Button small tier="secondary" onClick={() => setAdding(!adding)}>
          {t('manual.set.upload')}
        </Button>
      }
    >
      {adding ? <Upload models={names.join(', ')} done={() => setAdding(false)} /> : null}
      {list.isSuccess && shown.length === 0 ? (
        <p className="v2-sub">{t('manual.set.none')}</p>
      ) : null}
      {shown.length > 0 ? <ManualTable rows={shown} /> : null}
    </Panel>
  );
}

function ManualTable({ rows }: { rows: Manual[] }) {
  const { t } = useTranslation();
  return (
    <div className="v2-table-wrap">
      <table className="v2-table">
        <thead>
          <tr>
            <th scope="col">{t('manual.set.col.title')}</th>
            <th scope="col">{t('manual.set.col.kind')}</th>
            <th scope="col">{t('manual.set.col.models')}</th>
            <th scope="col">{t('manual.set.col.reading')}</th>
            <th scope="col" className="v2-num">
              {t('manual.set.col.check')}
            </th>
            <th scope="col" className="v2-num">
              {t('manual.set.col.hidden')}
            </th>
            <th scope="col">
              <span className="v2-sr">{t('manual.set.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const reading = readingState(m);
            return (
              <tr key={m.id}>
                <td>{m.title}</td>
                <td>{m.kind ? t(`manual.kind.${m.kind}`) : ''}</td>
                <td>{m.models.join(', ')}</td>
                <td>{t(reading.key, reading.values ?? {})}</td>
                <td className="v2-num">{m.pagesToCheck}</td>
                <td className="v2-num">{m.withheld}</td>
                <td>
                  <Link className={tierClass('ghost', true)} to={`/settings/manual/${m.id}`}>
                    {t('manual.set.open')}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Upload({ models, done }: { models: string; done: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ManualKind>('troubleshooting');
  const [fits, setFits] = useState(models);
  const send = useMutation({
    mutationFn: () => uploadManual({ file: file!, title: title.trim(), kind, models: fits }),
    onSuccess: () => {
      // Close at once: the next upload opens a fresh form, never this one with the last file's title and kind.
      done();
      void client.invalidateQueries({ queryKey: ['manuals'] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (file && title.trim() !== '') send.mutate();
  };
  const problem =
    send.error instanceof ApiError ? send.error.message : send.isError ? t('manual.failed') : null;
  return (
    <form className="v2-stack v2-manual-upload" onSubmit={submit}>
      <FileAndTitle setFile={setFile} title={title} setTitle={setTitle} />
      <KindAndModels kind={kind} setKind={setKind} fits={fits} setFits={setFits} />
      <p className="v2-sub">{t('manual.up.replaces')}</p>
      <p className="v2-sub">{t('manual.set.uploadNote')}</p>
      {problem ? <Notice tone="loss" title={problem} /> : null}
      <div className="v2-row v2-gap-6">
        <Button
          primary
          disabled={!file || title.trim() === '' || send.isPending}
          onClick={() => {
            if (file && title.trim() !== '') send.mutate();
          }}
        >
          {t(send.isPending ? 'manual.up.sending' : 'manual.up.send')}
        </Button>
      </div>
    </form>
  );
}

function KindAndModels(p: {
  kind: ManualKind;
  setKind: (k: ManualKind) => void;
  fits: string;
  setFits: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <label className="v2-field">
        <span>{t('manual.up.kind')}</span>
        <select value={p.kind} onChange={(e) => p.setKind(e.target.value as ManualKind)}>
          {MANUAL_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`manual.kind.${k}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="v2-field">
        <span>{t('manual.up.models')}</span>
        <input value={p.fits} onChange={(e) => p.setFits(e.target.value)} />
        <small className="v2-sub">{t('manual.up.modelsHint')}</small>
      </label>
    </>
  );
}

/** The PDF and its title. The title follows the chosen file until someone types their own. */
function FileAndTitle(p: {
  setFile: (f: File | null) => void;
  title: string;
  setTitle: (v: string) => void;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(false);
  const { setFile, title, setTitle } = p;
  return (
    <>
      <label className="v2-field">
        <span>{t('manual.up.file')}</span>
        <input
          type="file"
          accept="application/pdf"
          required
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            if (f && !typed) setTitle(f.name.replace(/\.pdf$/i, ''));
          }}
        />
      </label>
      <label className="v2-field">
        <span>{t('manual.up.name')}</span>
        <input
          value={title}
          maxLength={120}
          required
          onChange={(e) => {
            setTitle(e.target.value);
            setTyped(true);
          }}
        />
      </label>
    </>
  );
}
