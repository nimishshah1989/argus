import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldLabel, SelectBox } from '../../../ui/v2/floor-kit.js';
import { cellsOf } from './upcoming-model.js';

/** A cell to choose, on a login that has none of its own; nothing while the list holds one cell only. */
export function CellPick(p: {
  items: readonly { cell: string | null }[];
  value: string;
  onChange: (cell: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const cells = cellsOf(p.items);
  if (cells.length < 2) return null;
  return (
    <div className="v2-floor-field-group">
      <FieldLabel htmlFor={id}>{t('pmreq.cell')}</FieldLabel>
      <SelectBox id={id} value={p.value} onChange={(event) => p.onChange(event.target.value)}>
        <option value="">{t('pmreq.allCells')}</option>
        {cells.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </SelectBox>
    </div>
  );
}
