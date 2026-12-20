import { useTranslation } from 'react-i18next';
import { Segmented } from '../../../ui/v2/segmented.js';
import { EMPTY_QUERY, type LogModel, type LogQuery } from './model.js';

/** The production log's key in the choice; any other key is a machine category's own name. */
const CNC = '';

/**
 * Bhaven's review row 57 (ADR 0213): which machines' breakdowns the log shows, CNC or one other category, never mixed.
 * Choosing one starts the log afresh (no filter of one category carries into another). Hidden when the plant has
 * breakdowns in no other category.
 */
export function GroupChoice({
  model,
  onQuery,
}: {
  model: LogModel;
  onQuery: (query: LogQuery) => void;
}) {
  const { t } = useTranslation();
  const groups = model.groups ?? [];
  if (groups.length === 0) return null;
  const options = [
    { key: CNC, label: t('bdReview.group.cnc') },
    ...groups.map((group) => ({ key: group, label: group })),
  ];
  return (
    <Segmented
      label={t('bdReview.group.label')}
      options={options}
      value={model.query.group ?? CNC}
      onChange={(group) => onQuery({ ...EMPTY_QUERY, ...(group === CNC ? {} : { group }) })}
    />
  );
}
