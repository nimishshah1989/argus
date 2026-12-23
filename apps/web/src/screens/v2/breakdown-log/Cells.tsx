/* eslint-disable i18next/no-literal-string -- tones and icon names only; every visible word comes from the model */
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import type { LogModel, LogRow } from './model.js';

const chips = (people: LogRow['doneBy']) => (
  <div className="v2-row v2-gap-6">
    {people.map((p) => (
      <EntityChip key={p.id} {...p} />
    ))}
  </div>
);

/** Who did the job; under them, when anyone did, who supported it (Bhavin's 11 Nov detail view). */
export function DoneBy({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  return (
    <>
      {row.doneBy.length === 0 ? <span className="v2-sub">{words.nobody}</span> : chips(row.doneBy)}
      {row.supportedBy.length === 0 ? null : (
        <div className="v2-row v2-gap-6 v2-log-support">
          <span className="v2-sub">{words.supportedBy}</span>
          {chips(row.supportedBy)}
        </div>
      )}
    </>
  );
}

/** A long stop's tag (icon and word, never colour alone) before its hours, inside the same number-and-bar every row
    has, so the column reads as one (Nimish, 23 Dec: the tag on some rows and a bar on others looked ragged). */
export function SeverityMark({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  if (row.severity === null) return null;
  return (
    <KeyPill
      text={row.severity === 'long' ? words.long : words.watch}
      tone={row.severity === 'long' ? 'loss' : 'risk'}
      icon={row.severity === 'long' ? 'alert' : 'clock'}
    />
  );
}

/** The code as a badge that says what it means; PM is its own planned-work tag. Its type (E, M, E/M) sits beside it
    when there is room. */
export function CodeBadge({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  if (row.code === '—') return <>—</>;
  const meaning = row.codeLabel ?? '';
  const named = meaning === '' ? row.code : `${row.code}: ${meaning}`;
  const cat = row.code === 'PM' ? undefined : FAMILY_CAT[row.family ?? ''];
  return (
    <div
      title={named}
      className="v2-log-code"
      data-meaning={meaning === '' || meaning === row.code ? undefined : meaning}
    >
      <KeyPill
        text={row.code}
        tone={row.code === 'PM' ? 'plan' : 'neutral'}
        icon={row.code === 'PM' ? 'wrench' : undefined}
        cat={cat}
      />
      {meaning === '' ? null : <span className="v2-sr">{`: ${meaning}`}</span>}
      {row.type === '' ? null : <span className="v2-sub">{`${words.type} ${row.type}`}</span>}
    </div>
  );
}

/** A code's colour is its family, from the row's own type: electrical, mechanical, or both. Never good or bad. */
const FAMILY_CAT: Record<string, number | undefined> = { E: 1, M: 2, EM: 3 };
