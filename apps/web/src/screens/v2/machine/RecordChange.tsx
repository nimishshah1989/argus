/* eslint-disable i18next/no-literal-string -- field names, query keys and the date locale only; every visible word goes through t() */
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { canSettingsLists } from '@uptimo/domain';
import { recordIntervention, type Me } from '../../../api.js';
import { actorFrom } from '../../../components/actionSpecs.js';
import type { FormSheetProps } from '../../../ui/v2/crud-model.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { Form, FormSheet } from '../../../ui/v2/form-sheet.js';
import { Notice } from '../../../ui/v2/notice.js';

/** The plant's calendar day now, as YYYY-MM-DD (en-CA writes days that way). */
export function plantDay(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

/** Who may record a change: the maintenance head and admin, as the server's `canSettingsLists`. */
export function recordsChanges(me: Me | undefined): boolean {
  const actor = me ? actorFrom(me) : null;
  return actor !== null && canSettingsLists(actor);
}

type SheetWords = Omit<FormSheetProps, 'open' | 'onOpenChange' | 'pending' | 'error' | 'onSubmit'>;

/** The sheet's words and fields: the day (required, today by default, never later) and what changed (300 letters). */
function sheetWords(t: TFunction, code: string, today: string): SheetWords {
  const later = (v: Record<string, string>) => (v.changedOn ?? '') > today;
  return {
    title: t('interventions.title', { code }), // ui-allow: entity-code the drawer's label is plain text (S31 title)
    description: t('interventions.intro'),
    submitLabel: t('interventions.submit'),
    backLabel: t('interventions.back'),
    fields: [
      { name: 'changedOn', label: t('interventions.changedOn'), kind: 'date', required: true },
      {
        name: 'what',
        label: t('interventions.what'),
        required: true,
        multiline: true,
        maxLength: 300,
      },
    ],
    initial: { changedOn: today },
    offlineAllowed: false,
    blocked: later,
    note: (v) => (later(v) ? t('interventions.future') : null),
  };
}

/**
 * Hands an open sheet to the page shell's drawer and takes it back when it closes or the button goes. The sheet's words
 * and handlers follow `deps`; re-sending on every render would loop through the page.
 */
function useSheetInDrawer(
  onDrawer: ((drawer: DrawerSpec | null) => void) | undefined,
  sheet: FormSheetProps,
  deps: unknown[],
): void {
  useEffect(() => {
    if (!onDrawer) return;
    onDrawer(
      sheet.open
        ? {
            id: 'record-change',
            label: sheet.title,
            onClose: () => sheet.onOpenChange(false),
            content: <Form {...sheet} />,
          }
        : null,
    );
  }, [onDrawer, ...deps]);
  useEffect(() => (onDrawer ? () => onDrawer(null) : undefined), [onDrawer]);
}

/**
 * "Record a change" on the Machine page (wireframe S31): a button opening the kit form sheet with
 * the day (today by default, never after today) and what changed. The machine is the page's own. Argus picks the
 * comparison machines itself; the "did the change work" insight judges it after 60 days. The page draws it only for
 * `recordsChanges` logins. On the page the sheet goes to the shell's drawer through `onDrawer` (an inline sheet would
 * draw inside the page column); without it, the kit sheet draws in place.
 */
export function RecordChange(p: {
  machineId: string;
  code: string;
  timeZone: string;
  onDrawer?: (drawer: DrawerSpec | null) => void;
}): ReactNode {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const today = plantDay(p.timeZone);

  async function submit(values: Record<string, string>): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      await recordIntervention({
        machineId: p.machineId,
        changedOn: values.changedOn ?? today,
        what: (values.what ?? '').trim(),
      });
      setDone(true);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setPending(false);
    }
  }

  const sheet: FormSheetProps = {
    open,
    onOpenChange: setOpen,
    ...sheetWords(t, p.code, today),
    pending,
    error,
    onSubmit: submit,
  };
  useSheetInDrawer(p.onDrawer, sheet, [open, pending, error, today]);

  return (
    <div className="v2-stack v2-ticket-gap-sm">
      <div>
        <button
          type="button"
          className="v2-btn"
          onClick={() => {
            setDone(false);
            setError(null);
            setOpen(true);
          }}
        >
          {t('interventions.open')}
        </button>
      </div>
      {done ? <Notice tone="neutral" icon="check" title={t('interventions.done')} /> : null}
      {p.onDrawer ? null : <FormSheet {...sheet} />}
    </div>
  );
}
