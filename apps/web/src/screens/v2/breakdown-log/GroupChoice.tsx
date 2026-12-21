import { useTranslation } from 'react-i18next';
import { Segmented } from '../../../ui/v2/segmented.js';
import type { Segment } from '../../../api.js';
import { EMPTY_QUERY, type LogQuery } from './model.js';

/** The production log's key in the choice; any other key is a machine category's own name. */
const CNC = '';

/**
 * Bhaven's review row 57 (ADR 0213): which machines' breakdowns the log shows, CNC or one other category, never mixed.
 * Choosing one starts the log afresh (no filter of one category carries into another). Every category of the plant is
 * offered, with or without breakdowns, so the choice is always there to find (review comment, 21 Dec: "unable to see
 * this"); hidden only on a plant with no category but CNC.
 */
export function GroupChoice({
  groups,
  value,
  onQuery,
}: {
  groups: readonly string[];
  value: string | undefined;
  onQuery: (query: LogQuery) => void;
}) {
  const { t } = useTranslation();
  if (groups.length === 0) return null;
  const options = [
    { key: CNC, label: t('bdReview.group.cnc') },
    ...groups.map((group) => ({ key: group, label: group })),
  ];
  return (
    <Segmented
      label={t('bdReview.group.label')}
      options={options}
      value={value ?? CNC}
      onChange={(group) => onQuery({ ...EMPTY_QUERY, ...(group === CNC ? {} : { group }) })}
    />
  );
}

const isCnc = (segment: Segment) => segment.code.trim().toUpperCase() === 'CNC';

/**
 * The categories the choice offers: the plant's own segments other than CNC, by code as the engine groups them, in the
 * plant's order, then any other category the engine found breakdowns in (a CNC machine left out of production data goes
 * by its category).
 */
export function choiceGroups(
  segments: readonly Segment[],
  withBreakdowns: readonly string[],
): string[] {
  const plant = [...segments]
    .filter((segment) => !isCnc(segment))
    .sort((a, b) => a.sort - b.sort)
    .map((segment) => segment.code.trim());
  return [...new Set([...plant, ...withBreakdowns])];
}
