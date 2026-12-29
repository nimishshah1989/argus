/* eslint-disable i18next/no-literal-string -- query keys and field names only; every visible word goes through t() */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PersonAdmin } from '@uptimo/shared/people';
import { ApiError, defineResource } from '../../../data/index.js';
import type { CrudCtx } from '../../../patterns/crud-spec.js';
import { sheetFields } from '../../../ui/v2/crud-model.js';
import { Form } from '../../../ui/v2/form-sheet.js';
import { peopleSpec } from './people-specs.js';

const people = defineResource<PersonAdmin, PersonAdmin>({ key: 'people', path: '/api/v1/people' });
const shifts = defineResource<unknown, unknown>({ key: 'shifts', path: '/api/v1/shifts' });

type Open = 'edit' | 'off' | null;

/** The person's own fields as the form holds them: every field of the People list's form, as text. */
const valuesOf = (person: PersonAdmin): Record<string, string> =>
  Object.fromEntries(
    peopleSpec.fields.map((f) => [f.name, String(person[f.name as keyof PersonAdmin] ?? '')]),
  );

function useSend(person: PersonAdmin, done: () => void) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (body: Record<string, unknown>): Promise<boolean> => {
    setPending(true);
    setError(null);
    try {
      await people.update(person.id, body);
      await client.invalidateQueries({ queryKey: ['people'] });
      done();
      return true;
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : t('kit.crud.error'));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { send, pending, error };
}

/**
 * The person's details on their own page (29 Dec: one button per row in the list, so Open holds everything): Edit
 * details opens the same form the list's Edit did, and Switch off asks a reason first, as the list's switch did.
 */
export function PersonDetails({ person, onOff }: { person: PersonAdmin; onOff: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const list = shifts.useList();
  const ctx: CrudCtx = { t, lookups: { shifts: list.data?.pages.flatMap((p) => p.items) ?? [] } };
  const edit = useSend(person, () => setOpen(null));
  const off = useSend(person, onOff);
  if (open === 'edit')
    return (
      <Form
        open
        onOpenChange={(o) => o || setOpen(null)}
        title={t('kit.crud.editTitle', { name: person.name })}
        submitLabel={t('kit.crud.save')}
        fields={sheetFields(peopleSpec, person, ctx)}
        initial={valuesOf(person)}
        backLabel={t('common.back')}
        offlineAllowed={false}
        pending={edit.pending}
        error={edit.error}
        onSubmit={(values) => edit.send({ ...values, active: person.active })}
      />
    );
  if (open === 'off')
    return (
      <Form
        open
        onOpenChange={(o) => o || setOpen(null)}
        title={t('kit.crud.switchOffRow', { name: person.name })}
        submitLabel={t('kit.crud.switchOff')}
        description={t('people.switchOff.hint')}
        fields={[{ name: 'reason', label: t('kit.crud.reason'), required: true, multiline: true }]}
        backLabel={t('common.back')}
        offlineAllowed={false}
        pending={off.pending}
        error={off.error}
        onSubmit={(values) => off.send({ active: false, reason: values.reason })}
      />
    );
  return (
    <div className="v2-people-actions">
      <button type="button" className="v2-btn v2-btn-ghost" onClick={() => setOpen('edit')}>
        {t('people.details.edit')}
      </button>
      {person.active ? (
        <button type="button" className="v2-btn v2-btn-ghost" onClick={() => setOpen('off')}>
          {t('kit.crud.switchOff')}
        </button>
      ) : null}
    </div>
  );
}
