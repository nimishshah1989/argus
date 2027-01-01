import { useTranslation } from 'react-i18next';
import type { LeaveFile } from '@uptimo/shared/leave';
import { describeFailure } from '../../../../data/index.js';
import { plantZone } from '../../../../offline/cache.js';
import type { RequestSource } from './kinds.js';
import { useCancelLeave, useFileLeave, useLeave, useSignLeave } from './data.js';
import { leaveSheet } from './LeaveForm.js';
import { balanceHint, formValues, leaveRow, signedNote } from './model.js';

/** The plant's day now, YYYY-MM-DD: the form's first and last day start on it. */
const today = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: plantZone() }).format(new Date());

/** Leave as a kind of "My requests" (ADR 0431). */
export function useLeaveSource(): RequestSource {
  const { t } = useTranslation();
  const read = useLeave();
  const file = useFileLeave();
  const sign = useSignLeave();
  const cancel = useCancelLeave();
  const home = read.data;
  const submit = async (values: Record<string, string>): Promise<boolean> => {
    const v = formValues(values);
    const body: LeaveFile = {
      ...(v.personId && v.personId !== home?.me?.personId ? { personId: v.personId } : {}),
      typeCode: v.typeCode,
      from: v.from,
      to: v.to,
      halfDay: v.length === 'half',
      ...(v.reason.trim() ? { reason: v.reason.trim() } : {}),
    };
    try {
      await file.mutateAsync(body);
      return true;
    } catch {
      return false;
    }
  };
  return {
    kind: 'leave',
    label: t('requests.kind.leave'),
    hint: home ? balanceHint(t, home) : null,
    summary: home ? balanceHint(t, home) : null,
    mine: home ? home.mine.map((r) => leaveRow(t, r, home.steps)) : [],
    toSign: home ? home.toSign.map((r) => leaveRow(t, r, home.steps)) : [],
    ready: home !== undefined,
    failed: read.isError,
    canStart:
      home !== undefined && (home.me !== null || (home.canFileForOthers && home.people.length > 0)),
    sign: async (id, decision, reason) =>
      signedNote(
        t,
        await sign.mutateAsync({ id, body: { decision, ...(reason ? { note: reason } : {}) } }),
        home?.steps ?? [],
      ),
    cancel: (id) => cancel.mutateAsync(id),
    start: {
      sheet: home
        ? {
            ...leaveSheet(t, home, today()),
            onSubmit: submit,
            pending: file.isPending,
            error: file.isError ? describeFailure(file.error) : null,
          }
        : { ...emptySheet, onSubmit: submit },
    },
  };
}

const emptySheet = {
  title: '',
  submitLabel: '',
  fields: [],
  offlineAllowed: false,
};
