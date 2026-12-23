import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AuditForms, DocHead as Head } from '@uptimo/shared';
import { getConfig, getMe } from '../../../api.js';
import { holds, http } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { DocHeadBar } from './DocHeadBar.js';
import { SaveNote } from '../settings/save-note.js';
import { headOf, mergedForms } from './model.js';

/** The register's number and title as the page shows them: the plant's own, else the fallback. */
export function useDocHead(register: keyof AuditForms, fallback: Required<Head>): Required<Head> {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return headOf(config.data?.docHeads?.[register], fallback);
}

/**
 * A controlled register's document number and title at the top of its page (Bhaven's review row 24), with the page's
 * action slot beside them. The plant head and the admin edit both in place; they are kept in the setting
 * `audit.forms` under `register`, which the audit pack and every download of the register read.
 */
export function DocHead({
  register,
  fallback,
  children,
}: {
  register: keyof AuditForms;
  /** The number and title when the plant has set none. */
  fallback: Required<Head>;
  /** The page's own actions (its downloads). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const [editing, setEditing] = useState(false);
  const head = useDocHead(register, fallback);
  const mayEdit = holds(role, 'settings.lists');
  return (
    <div className="v2-stack v2-gap-12">
      <DocHeadBar
        head={head}
        edit={
          mayEdit && !editing ? (
            <button
              type="button"
              className={`${tierClass('ghost', true)} v2-doc-head-edit`}
              aria-label={t('review.doc.edit')}
              onClick={() => setEditing(true)}
            >
              {t('kit.crud.edit')}
            </button>
          ) : null
        }
      >
        {children}
      </DocHeadBar>
      {editing ? (
        <DocHeadForm register={register} head={head} onDone={() => setEditing(false)} />
      ) : null}
    </div>
  );
}

const NUMBER = 'formNo';
const TITLE = 'title';

/** Writes one register's number and title into `audit.forms`, every other register and field kept as stored. */
async function saveDocHead(register: keyof AuditForms, draft: Required<Head>): Promise<void> {
  const rows = await http<{ key: string; value: unknown }[]>('/api/v1/settings');
  const value = mergedForms(rows.find((row) => row.key === 'audit.forms')?.value, register, draft);
  await http('/api/v1/settings/audit.forms', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ value }),
  });
}

function DocField(p: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="v2-crud-field">
      {p.label}
      <input
        type="text"
        maxLength={80}
        value={p.value}
        disabled={p.disabled}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </label>
  );
}

function DocHeadForm({
  register,
  head,
  onDone,
}: {
  register: keyof AuditForms;
  head: Required<Head>;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState(head);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'saved' | 'failed' | null>(null);
  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await saveDocHead(register, draft);
      await client.invalidateQueries({ queryKey: ['config'] });
      await client.invalidateQueries({ queryKey: ['audit-pack'] });
      onDone();
    } catch {
      setNote('failed');
    } finally {
      setBusy(false);
    }
  }
  const field = (key: keyof Head) => ({
    value: draft[key],
    disabled: busy,
    onChange: (value: string) => setDraft({ ...draft, [key]: value }),
  });
  return (
    <form className="v2-crud" onSubmit={(e) => void save(e)}>
      <fieldset className="v2-crud-form">
        <DocField label={t('review.doc.number')} {...field(NUMBER)} />
        <DocField label={t('review.doc.title')} {...field(TITLE)} />
      </fieldset>
      <div className="v2-crud-actions">
        <button type="submit" className="v2-btn v2-btn-primary" disabled={busy}>
          {t('review.doc.save')}
        </button>
        <Button onClick={onDone}>{t('review.doc.cancel')}</Button>
      </div>
      <SaveNote note={note} saved={t('review.doc.saved')} failed={t('review.doc.failed')} />
    </form>
  );
}
