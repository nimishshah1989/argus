/* eslint-disable i18next/no-literal-string -- prop values only; every visible string goes through t() */
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { FaultReading } from '@uptimo/domain/fault-codes';
import { ChoiceControl } from '../../../../ui/v2/choice-control.js';
import { Field } from '../../../../ui/v2/close-kit.js';
import { StatusPill } from '../../../../ui/v2/status-pill.js';
import { usePlantRules } from '../../../../api-fault-codes.js';
import {
  EMPTY_DRAFT,
  SHOWN_KINDS,
  choose,
  codesOfKind,
  allChecked,
  confirmAll,
  isChecked,
  fieldState,
  readingOf,
  shownCode,
  suggestion,
  type CodesDraft,
  type ShownKind,
} from '../../../../components/faultCodes.js';
import type { ReportValues } from '../../../../components/reportFields.js';

/** One code: the phone's own menu, the app's suggestion on top under "From your words". */
function CodeField(p: {
  kind: ShownKind;
  reading: FaultReading;
  draft: CodesDraft;
  onChange: (draft: CodesDraft) => void;
}): ReactNode {
  const { t } = useTranslation();
  const id = `report-code-${p.kind}`;
  const suggested = suggestion(p.reading, p.kind);
  const options = codesOfKind(p.kind).map((code) => ({
    value: code,
    label: t(`faultCodes.${p.kind}.${code}`),
  }));
  const groups = suggested
    ? [
        {
          label: t('faultCodes.suggested'),
          options: options.filter((o) => o.value === suggested.code),
        },
        { label: t('faultCodes.all'), options: options.filter((o) => o.value !== suggested.code) },
      ]
    : undefined;
  const value = shownCode(p.draft, p.reading, p.kind);
  const fromWords =
    !isChecked(p.draft, p.kind) &&
    suggested !== null &&
    value === suggested.code &&
    suggested.code !== 'NOWORK'; // "not" or "problem" tells the person nothing
  return (
    <div className="flex flex-col gap-1">
      <Field id={id} label={t(`faultCodes.label.${p.kind}`)}>
        <ChoiceControl
          id={id}
          value={value}
          options={options}
          groups={groups}
          empty={t('faultCodes.pick')}
          onChange={(code) => p.onChange(choose(p.draft, p.reading, p.kind, code))}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2" data-testid={`code-state-${p.kind}`}>
        <StatusPill group="codes" id={fieldState(p.draft, p.reading, p.kind)} />
        {fromWords ? (
          <span className="v2-crud-hint">{t('faultCodes.fromWord', { word: suggested.word })}</span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Part and fault at close-out (ADR 0330): where on the machine, which part and what went wrong, filled from the
 * technician's own words as they type (the plant's approved words first, ADR 0331), and why it happened, which only
 * they can say. Each field says in colour and words who stands behind it: checked, sure, suggestion or blank. "Looks right"
 * checks every field; changing one checks only that one, and "Looks right" stays for the rest. Closing without
 * checking keeps only what the app is sure of.
 */
export function FaultCodeCard({
  values,
  update,
}: {
  values: ReportValues;
  update: (patch: Partial<ReportValues>) => void;
}): ReactNode {
  const { t } = useTranslation();
  const { problem, correctiveAction } = values;
  const rules = usePlantRules().data?.rules;
  const reading = useMemo(
    () => readingOf(problem, correctiveAction, rules),
    [problem, correctiveAction, rules],
  );
  const draft = values.codes ?? EMPTY_DRAFT;
  const onChange = (next: CodesDraft) => update({ codes: next });
  return (
    <section data-testid="fault-codes" className="v2-card v2-pad flex flex-col gap-3">
      <h3 className="v2-h3">{t('faultCodes.title')}</h3>
      <p className="v2-sub">{t('faultCodes.sub')}</p>
      {SHOWN_KINDS.map((kind) => (
        <CodeField key={kind} kind={kind} reading={reading} draft={draft} onChange={onChange} />
      ))}
      {allChecked(draft) ? (
        <p role="status" className="v2-sub" data-testid="fault-codes-checked">
          {t('faultCodes.confirmed')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="v2-crud-hint">
            {t(draft.confirmed ? 'faultCodes.partlyChecked' : 'faultCodes.notChecked')}
          </p>
          <button
            type="button"
            className="v2-btn v2-btn-secondary"
            onClick={() => onChange(confirmAll(draft, reading))}
          >
            {t('faultCodes.confirm')}
          </button>
        </div>
      )}
    </section>
  );
}
