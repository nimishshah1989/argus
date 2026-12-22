import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_FROM, SearchSelect, type SearchGroup, type SearchOption } from './search-select.js';

/**
 * One field for one choice (ADR 0296): a list of up to twelve is the phone's own menu; a longer one (machines, people,
 * codes) is the kit's searchable field. Never a search box beside a menu. Groups ("Used last") show as headings in
 * either.
 */
export function ChoiceControl(p: {
  id: string;
  ariaLabel?: string;
  value: string;
  options: readonly SearchOption[];
  groups?: readonly SearchGroup[];
  onChange: (value: string) => void;
  /** The empty choice's words ("Select…", "Any machine", "Nobody"). */
  empty: string;
  /** Let a typed word stand when the list lacks it (a place); always the searchable field then. */
  typed?: boolean;
  className?: string;
  /** The box's own class (the floor's big boxes); the menu takes it too. */
  inputClassName?: string;
}): ReactNode {
  const { t } = useTranslation();
  const grouped = p.groups?.filter((g) => g.options.length > 0);
  const groups = grouped && grouped.length > 1 ? grouped : undefined;
  if (p.typed || p.options.length >= SEARCH_FROM)
    return (
      <SearchSelect
        {...p}
        groups={groups}
        noMatch={t('kit.search.noMatch')}
        typed={p.typed ? { label: (text) => t('kit.search.use', { text }) } : undefined}
      />
    );
  const option = (o: SearchOption) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  );
  return (
    <select
      id={p.id}
      aria-label={p.ariaLabel}
      className={p.inputClassName ?? p.className}
      value={p.value}
      onChange={(event) => p.onChange(event.target.value)}
    >
      <option value="">{p.empty}</option>
      {groups
        ? groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map(option)}
            </optgroup>
          ))
        : p.options.map(option)}
    </select>
  );
}
