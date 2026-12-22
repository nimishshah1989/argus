import { useState, type ReactNode } from 'react';

/** The pieces of the ticket's close screens on the kit (styles in close.css). */

export interface FinishTimeProps {
  title: string;
  /** Names the time for assistive tech, e.g. "Finish time". */
  label: string;
  time: string;
  /** Right of the time: "Now" or how long ago. */
  status: string;
  hint: string;
  earlier: string;
  now: string;
  later: string;
  canEarlier: boolean;
  canNow: boolean;
  /** The finish is the moment the screen opened: the Now step shows as selected. */
  isNow: boolean;
  canLater: boolean;
  onEarlier: () => void;
  onNow: () => void;
  onLater: () => void;
}

function StepButton(p: { label: string; enabled: boolean; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="v2-btn v2-btn-ghost"
      disabled={!p.enabled}
      aria-pressed={p.pressed}
      onClick={p.onClick}
    >
      {p.label}
    </button>
  );
}

/** "When did you finish?": the time large, then three buttons that move it in steps. */
export function FinishTime(p: FinishTimeProps) {
  return (
    <section className="v2-card v2-pad">
      <h2 className="v2-h2">{p.title}</h2>
      <div className="v2-finish-time">
        <output aria-label={p.label}>{p.time}</output>
        <span className="v2-sub">{p.status}</span>
      </div>
      <div className="v2-finish-steps">
        <StepButton
          label={p.earlier}
          enabled={p.canEarlier}
          pressed={false}
          onClick={p.onEarlier}
        />
        <StepButton label={p.now} enabled={p.canNow} pressed={p.isNow} onClick={p.onNow} />
        <StepButton label={p.later} enabled={p.canLater} pressed={false} onClick={p.onLater} />
      </div>
      <p className="v2-sub">{p.hint}</p>
    </section>
  );
}

/** A hint line over the screen's one primary button, pinned to the foot of the page. */
export function ScreenFooter({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <div className="v2-close-foot">
      <p>{hint}</p>
      {children}
    </div>
  );
}

/** A label over one control; `id` is the control's id. */
export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="v2-close-field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/** A labelled choice: an empty first option, then the options. */
export function ChoiceField(props: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  /** The empty option's words ("Select", or a dash for "nobody"). */
  empty: string;
}) {
  return (
    <Field id={props.id} label={props.label}>
      <select
        id={props.id}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        <option value="">{props.empty}</option>
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Label left, value right, one row per fact. */
export function FactRows({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="v2-card v2-pad v2-fact-rows">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Three figures side by side: a small label over the number. */
export function MinuteTiles({ tiles }: { tiles: { label: string; value: string }[] }) {
  return (
    <dl className="v2-minute-tiles">
      {tiles.map((tile) => (
        <div key={tile.label} className="v2-card v2-pad">
          <dt>{tile.label}</dt>
          <dd>{tile.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One moment on a ticket's timeline, and the stretch after it ("2 min working"). */
export interface StretchRow {
  key: string;
  label: string;
  time: string;
  /** The stretch to the next moment; none on the last. */
  gap?: string;
  /** What the stretch was, for its colour: working, paused, pickup, response or running. */
  state?: string;
}

/**
 * The ticket's moments from the report to the finish, each with its clock time, and between them the minutes of the
 * stretch, so the figures under it can be checked at a glance (Bhaven's 22 Dec note D6).
 */
export function StretchTimeline({ title, rows }: { title: string; rows: StretchRow[] }) {
  return (
    <section className="v2-card v2-pad" aria-label={title}>
      <h2 className="v2-h2">{title}</h2>
      <ol className="v2-stretch-line">
        {rows.map((row) => (
          <li key={row.key}>
            <div className="v2-stretch-mark">
              <span>{row.label}</span>
              <time className="v2-num">{row.time}</time>
            </div>
            {row.gap ? (
              <p className="v2-stretch-gap" data-state={row.state}>
                {row.gap}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

export type CodeOption = { value: string; label: string };

/**
 * What a code list shows: the recent codes that are still offered (newest first) and the rest, both narrowed to the
 * search text (matched in the label or the code). The chosen code always stays, so the box never goes blank under it.
 */
export function pickerGroups(
  options: readonly CodeOption[],
  recent: readonly string[],
  query: string,
  chosen: string,
): { recent: CodeOption[]; rest: CodeOption[] } {
  const needle = query.trim().toLowerCase();
  const shows = (option: CodeOption) =>
    option.value === chosen ||
    needle === '' ||
    option.label.toLowerCase().includes(needle) ||
    option.value.toLowerCase().includes(needle);
  const byValue = new Map(options.map((option) => [option.value, option]));
  const first = recent
    .map((value) => byValue.get(value))
    .filter((option): option is CodeOption => option !== undefined && shows(option));
  const taken = new Set(first.map((option) => option.value));
  return { recent: first, rest: options.filter((o) => !taken.has(o.value) && shows(o)) };
}

/**
 * A coded list as a searchable pick (S29): type to narrow the list, then pick; the codes this login used last sit
 * on top. The choice is the plant's list, as before: nothing outside it can be picked.
 */
export function CodePicker(props: {
  id: string;
  label: string;
  value: string;
  options: readonly CodeOption[];
  /** The codes this login used last, newest first. */
  recent: readonly string[];
  onChange: (value: string) => void;
  /** The empty option's words ("Select"). */
  empty: string;
  /** The search box's words ("Type to search"). */
  search: string;
  /** The heading over the recent codes ("Used last"). */
  recentLabel: string;
  /** The heading over the rest ("All codes"). */
  allLabel: string;
}) {
  const [query, setQuery] = useState('');
  const groups = pickerGroups(props.options, props.recent, query, props.value);
  const option = (o: CodeOption) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  );
  return (
    <Field id={props.id} label={props.label}>
      <input
        type="search"
        aria-label={props.search}
        aria-controls={props.id}
        placeholder={props.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <select
        id={props.id}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        <option value="">{props.empty}</option>
        {groups.recent.length > 0 ? (
          <>
            <optgroup label={props.recentLabel}>{groups.recent.map(option)}</optgroup>
            <optgroup label={props.allLabel}>{groups.rest.map(option)}</optgroup>
          </>
        ) : (
          groups.rest.map(option)
        )}
      </select>
    </Field>
  );
}
