/* eslint-disable i18next/no-literal-string -- column keys, tones, ids and option values only; every visible word goes through t() */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import {
  SPEC_FIELDS,
  type Envelope,
  type MachineModelBody,
  type MachineModelPage,
  type SheetProposal,
  type SpecKey,
  type StoredSpec,
} from '@uptimo/shared/machine-specs';
import { getBrand, getMe } from '../../../api.js';
import { BackButton } from '../../../ui/v2/back-button.js';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { CAPACITY_PATH, getModel, modelKeyOf, removeModel, saveModel } from './api.js';
import { SheetReader } from './SheetReader.js';
import { Chips, useWords } from './Tables.js';
import { bodyOf, draftOf, type Draft } from './form.js';
import './capacity.css';

/** Who confirmed a saved value, when, and the sheet page it came from. */
/** Where a saved value came from: a sheet's page, or the site it was found on (ADR 0380). */
function sourceWords(
  source: NonNullable<StoredSpec['source']>,
  t: ReturnType<typeof useWords>['t'],
): string {
  if ('fileName' in source)
    return t('specs.fromSheet', { file: source.fileName, page: source.page });
  const site = URL.canParse(source.url) ? new URL(source.url).hostname : source.url;
  return t(`specs.fromWeb.${source.kind}`, { site });
}

function SavedNote({ saved }: { saved: StoredSpec }) {
  const { t } = useWords();
  return (
    <p className="v2-sub">
      {saved.confirmedBy
        ? t('specs.confirmed', {
            who: saved.confirmedBy,
            when: new Date(saved.confirmedAt).toLocaleDateString('en-IN'),
          })
        : t('specs.confirmed.anon', {
            when: new Date(saved.confirmedAt).toLocaleDateString('en-IN'),
          })}
      {saved.source ? ` · ${sourceWords(saved.source, t)}` : ''}
    </p>
  );
}

/**
 * One machine model's maker specs (ADR 0280): read values off a PDF kept on one of its machines, tick each one that
 * matches the sheet, or type them in; save once and every machine of the model has them.
 */

function SpecInput({
  k,
  draft,
  setDraft,
  page,
  readOnly,
}: {
  k: SpecKey;
  draft: Draft;
  setDraft: (d: Draft) => void;
  page: MachineModelPage;
  readOnly: boolean;
}) {
  const { t } = useWords();
  const field = SPEC_FIELDS.find((f) => f.key === k)!;
  const entry = draft.specs[k];
  const id = useId();
  const saved = page.model?.specs[k];
  const set = (patch: Partial<Draft['specs'][SpecKey]>) =>
    setDraft({ ...draft, specs: { ...draft.specs, [k]: { ...entry, ...patch } } });
  return (
    <div className="v2-crud-field">
      <label htmlFor={id}>
        {field.unit ? `${t(`spec.${k}`)} (${field.unit})` : t(`spec.${k}`)}
      </label>
      <input
        id={id}
        type={field.text ? 'text' : 'number'}
        inputMode={field.text ? undefined : 'decimal'}
        disabled={readOnly}
        value={entry.text}
        onChange={(e) => set({ text: e.target.value, read: null, ticked: false })}
      />
      {entry.read ? (
        <label className="v2-target">
          <input
            type="checkbox"
            checked={entry.ticked}
            onChange={(e) => set({ ticked: e.target.checked })}
          />
          {t('specs.correct')} · {t('specs.read', { page: entry.read.page, line: entry.read.line })}
        </label>
      ) : null}
      {saved && !entry.read ? <SavedNote saved={saved} /> : null}
    </div>
  );
}

type SetDraft = (d: Draft) => void;

function ModelFields({
  draft,
  setDraft,
  readOnly,
}: {
  draft: Draft;
  setDraft: SetDraft;
  readOnly: boolean;
}) {
  const { t } = useWords();
  const text = (field: 'name' | 'make' | 'aliases') => (
    <label className="v2-crud-field">
      {t(`specs.model.${field}`)}
      <input
        value={draft[field]}
        disabled={readOnly}
        onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
      />
    </label>
  );
  return (
    <Panel title={t('specs.model.title')}>
      <div className="v2-crud-form">
        <div className="v2-cap-fields">
          {text('name')}
          {text('make')}
          {text('aliases')}
        </div>
        <Segmented
          label={t('specs.model.envelope')}
          value={draft.envelope}
          options={[
            { key: 'table', label: t('specs.envelope.table') },
            { key: 'turning', label: t('specs.envelope.turning') },
          ]}
          onChange={(envelope) => setDraft({ ...draft, envelope })}
        />
      </div>
    </Panel>
  );
}

function SpecGroups(p: {
  draft: Draft;
  setDraft: SetDraft;
  page: MachineModelPage;
  readOnly: boolean;
}) {
  const { t } = useWords();
  const groups: { title: string; envelope: Envelope | null }[] = [
    { title: t(`specs.group.${p.draft.envelope}`), envelope: p.draft.envelope },
    { title: t('specs.group.other'), envelope: null },
  ];
  return groups.map((g) => (
    <fieldset key={g.title} className="v2-crud-form v2-cap-group">
      <legend className="v2-h3">{g.title}</legend>
      <div className="v2-cap-fields">
        {SPEC_FIELDS.filter((f) => f.envelope === g.envelope).map((f) => (
          <SpecInput key={f.key} k={f.key} {...p} />
        ))}
      </div>
    </fieldset>
  ));
}

function useModelWrites(keyOfModel: string) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: modelKeyOf(keyOfModel) });
    void client.invalidateQueries({ queryKey: ['capacity'] });
  };
  const save = useMutation({
    mutationFn: (body: MachineModelBody) => saveModel(keyOfModel, body),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: () => removeModel(keyOfModel), onSuccess: refresh });
  return { save, remove };
}

function FormActions({
  draft,
  saved,
  keyOfModel,
}: {
  draft: Draft;
  saved: boolean;
  keyOfModel: string;
}) {
  const { t } = useWords();
  const [asking, setAsking] = useState(false);
  const { save, remove } = useModelWrites(keyOfModel);
  const { body, unticked } = bodyOf(draft);
  const failed = save.error ?? remove.error;
  return (
    <>
      <div className="v2-crud-actions">
        {unticked > 0 ? <p className="v2-sub">{t('specs.unticked', { count: unticked })}</p> : null}
        <Button
          primary
          disabled={save.isPending || body === null}
          onClick={() => body && save.mutate(body)}
        >
          {save.isPending ? t('specs.saving') : t('specs.save')}
        </Button>
        {saved && !asking ? (
          <Button tier="tertiary" onClick={() => setAsking(true)}>
            {t('specs.remove')}
          </Button>
        ) : null}
      </div>
      {asking ? (
        <div className="v2-crud-actions" role="alert">
          <p className="v2-sub">{t('specs.remove.ask')}</p>
          <Button onClick={() => remove.mutate()}>{t('specs.remove.yes')}</Button>
          <Button onClick={() => setAsking(false)}>{t('specs.remove.no')}</Button>
        </div>
      ) : null}
      {save.isSuccess ? <p role="status">{t('specs.saved')}</p> : null}
      {failed ? <p role="alert">{t('specs.failed', { reason: failed.message })}</p> : null}
    </>
  );
}

function SpecForm({ page, keyOfModel }: { page: MachineModelPage; keyOfModel: string }) {
  const { t } = useWords();
  const [draft, setDraft] = useState<Draft>(() => draftOf(page));
  const readOnly = !page.may.edit;
  const take = (proposals: SheetProposal[], fileName: string) => {
    const specs = { ...draft.specs };
    for (const p of proposals)
      specs[p.key] = { text: String(p.value), read: { ...p, fileName }, ticked: false };
    setDraft({ ...draft, specs });
  };
  return (
    <>
      <ModelFields draft={draft} setDraft={setDraft} readOnly={readOnly} />
      {readOnly ? (
        <p className="v2-sub">{t('specs.readOnly')}</p>
      ) : (
        <SheetReader page={page} keyOfModel={keyOfModel} onRead={take} />
      )}
      <Panel title={t('specs.form.title')} sub={t('specs.form.sub')}>
        <SpecGroups draft={draft} setDraft={setDraft} page={page} readOnly={readOnly} />
        {readOnly ? null : (
          <FormActions draft={draft} saved={page.model !== null} keyOfModel={keyOfModel} />
        )}
      </Panel>
    </>
  );
}

function ModelBody({ keyOfModel }: { keyOfModel: string }) {
  const { t } = useWords();
  const read = useQuery({ queryKey: modelKeyOf(keyOfModel), queryFn: () => getModel(keyOfModel) });
  if (read.isError) return <ErrorState onRetry={() => void read.refetch()} />;
  if (!read.data) return <Skeleton blocks={3} />;
  const page = read.data;
  return (
    <>
      <BackButton home={CAPACITY_PATH} />
      <Panel title={t('specs.machines')}>
        {page.machines.length === 0 ? (
          <p className="v2-sub">{t('specs.machines.none')}</p>
        ) : (
          <Chips machines={page.machines} />
        )}
      </Panel>
      <SpecForm key={page.model?.updatedAt ?? 'new'} page={page} keyOfModel={keyOfModel} />
    </>
  );
}

export function ModelRoute() {
  const { t } = useTranslation();
  const { key = '' } = useParams();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('machines', role);
  const name =
    useQuery({ queryKey: modelKeyOf(key), queryFn: () => getModel(key) }).data?.name ?? key;
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'machines' }}
    >
      <EntityShell nav={nav} title={t('specs.title', { name })}>
        <ModelBody keyOfModel={key} />
      </EntityShell>
    </WhoContext.Provider>
  );
}
