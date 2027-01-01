/* eslint-disable i18next/no-literal-string -- field names and choice values only; every visible word goes through t() */
import type { TFunction } from 'i18next';
import type { LeaveHomeReply } from '@uptimo/shared/leave';
import type { FormField, FormSheetProps } from '../../../../ui/v2/crud-model.js';
import { formNote, formProblem, formValues } from './model.js';

type SheetWords = Omit<FormSheetProps, 'open' | 'onOpenChange' | 'pending' | 'error' | 'onSubmit'>;

/**
 * "Ask for leave" (ADR 0431): for whom (supervisors and up only), the type, first and last day, full days or a half
 * day, and a reason only the person and the signers see. The line under it says how many days and who signs.
 */
export function leaveSheet(t: TFunction, home: LeaveHomeReply, today: string): SheetWords {
  const forOthers = home.canFileForOthers && home.people.length > 0;
  const people = [
    ...(home.me ? [{ value: home.me.personId, label: t('leave.form.me') }] : []),
    ...home.people
      .filter((p) => p.id !== home.me?.personId)
      .map((p) => ({ value: p.id, label: p.name })),
  ];
  const fields: FormField[] = [
    ...(forOthers
      ? [
          {
            name: 'personId',
            label: t('leave.form.person'),
            kind: 'choice' as const,
            required: true,
            choices: people,
          },
        ]
      : []),
    {
      name: 'typeCode',
      label: t('leave.form.type'),
      kind: 'choice',
      required: true,
      choices: home.types.map((ty) => ({ value: ty.code, label: ty.label })),
    },
    { name: 'from', label: t('leave.form.from'), kind: 'date', required: true },
    { name: 'to', label: t('leave.form.to'), kind: 'date', required: true },
    {
      name: 'length',
      label: t('leave.form.length'),
      kind: 'choice',
      required: true,
      choices: [
        { value: 'full', label: t('leave.form.full') },
        { value: 'half', label: t('leave.form.half') },
      ],
    },
    { name: 'reason', label: t('leave.form.reason'), multiline: true, maxLength: 500 },
  ];
  return {
    title: forOthers ? t('leave.askFor') : t('leave.ask'),
    submitLabel: t('leave.form.send'),
    backLabel: t('leave.form.back'),
    fields,
    initial: {
      ...(home.me ? { personId: home.me.personId } : {}),
      typeCode: home.types[0]?.code ?? '',
      from: today,
      to: today,
      length: 'full',
    },
    offlineAllowed: false,
    blocked: (v) => formProblem(t, formValues(v)) !== null,
    note: (v) => formNote(t, home, formValues(v)),
  };
}
