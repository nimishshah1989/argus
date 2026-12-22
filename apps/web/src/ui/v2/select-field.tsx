import { useId } from 'react';
import { ChoiceControl } from './choice-control.js';
import { SEARCH_FROM } from './search-select.js';

/**
 * A labelled choice among many (more than a row of chips holds): "All" first, then the options. A long list (machines,
 * people) is the kit's searchable field, one box you type into (ADR 0296).
 */
export function SelectField({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  all: string;
  value: string;
  options: { key: string; label: string }[];
  onChange: (key: string) => void;
}) {
  const id = useId();
  if (options.length >= SEARCH_FROM)
    return (
      <div className="v2-select-field">
        <label htmlFor={id}>{label}</label>
        <ChoiceControl
          id={id}
          ariaLabel={label}
          className="v2-ss-compact"
          value={value}
          options={options.map((o) => ({ value: o.key, label: o.label }))}
          empty={all || label}
          onChange={onChange}
        />
      </div>
    );
  return (
    <label className="v2-select-field">
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
