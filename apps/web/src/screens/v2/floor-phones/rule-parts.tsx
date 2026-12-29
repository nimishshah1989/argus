/* eslint-disable i18next/no-literal-string -- class names and input types only; every visible word comes in as a prop */
import { useState, type ReactNode } from 'react';
import { Button } from '../../../ui/v2/button.js';
import type { Words } from './model.js';

/** One rule with an on/off switch (the kit's switch). */
export function Toggle({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="v2-fp-rule">
      <span>
        <span className="v2-fp-block">{label}</span>
        {hint ? <span className="v2-fp-block v2-fp-why">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        className="v2-switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span aria-hidden className="v2-switch-track" />
      </button>
    </div>
  );
}

/** One rule that is a number of minutes, kept inside what the server accepts. */
export function NumberRule({
  label,
  unit,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="v2-fp-rule">
      <span>{label}</span>
      <span>
        <input
          className="v2-fp-num"
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        />{' '}
        {unit}
      </span>
    </label>
  );
}

/** The chosen items as chips with a remove button each, then the control that adds one. */
export function Chips({
  items,
  name = (x) => x,
  remove,
  t,
  children,
}: {
  items: readonly string[];
  name?: (x: string) => string;
  remove: (x: string) => void;
  t: Words;
  children: ReactNode;
}) {
  return (
    <div className="v2-fp-chips">
      {items.map((x) => (
        <span key={x} className="v2-fp-tag">
          {name(x)}{' '}
          <button
            type="button"
            className="v2-btn-tertiary"
            aria-label={t('fphone.rules.remove', { what: name(x) })}
            onClick={() => remove(x)}
          >
            ×
          </button>
        </span>
      ))}
      {children}
    </div>
  );
}

/** A small text box and its Add button; the text is checked before it becomes a chip. */
export function AddChip({
  label,
  button,
  parse,
  add,
  t,
}: {
  label: string;
  button: string;
  parse: (text: string) => string | null;
  add: (x: string) => void;
  t: Words;
}) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const go = () => {
    const value = parse(text);
    setBad(!value);
    if (!value) return;
    add(value);
    setText('');
  };
  return (
    <>
      <input
        aria-label={label}
        placeholder={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button small onClick={go}>
        {button}
      </Button>
      {bad ? <span className="v2-fp-why">{t('fphone.rules.bad', { what: text })}</span> : null}
    </>
  );
}
