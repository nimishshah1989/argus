/* eslint-disable i18next/no-literal-string -- pill tones and icon names only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import type { PlantTaskItem } from '@uptimo/shared';
import { Icon } from '../../../ui/v2/icons.js';

const TONE: Record<PlantTaskItem['status'], string> = {
  upcoming: 'plan',
  open: 'neutral',
  working: 'decide',
  waiting: 'risk',
  closed: 'gain',
  cancelled: 'neutral',
};

/** A task's status as a kit pill; a late one is a loss pill that says so. */
export function TaskStatus({ item }: { item: Pick<PlantTaskItem, 'status' | 'late'> }) {
  const { t } = useTranslation();
  const tone = item.late ? 'loss' : TONE[item.status];
  const words = t(`ptask.status.${item.status}`);
  return (
    <span className={`v2-pill v2-pill-${tone}`}>
      {item.late ? `${t('ptask.late')} · ${words}` : words}
    </span>
  );
}

/** "Late" as a loss pill, for a row whose own status pill is the ticket's. */
export function LatePill() {
  const { t } = useTranslation();
  return <span className="v2-pill v2-pill-loss">{t('ptask.late')}</span>;
}

/** The category pill on a task row (the plant's own list words). */
export function CategoryPill({ label }: { label: string }) {
  return label ? <span className="v2-pill v2-pill-plan v2-ptask-cat">{label}</span> : null;
}

/** The small "Repeats" mark of a task from a repeat. */
export function RepeatMark() {
  const { t } = useTranslation();
  return (
    <span className="v2-ptask-repeat" title={t('repeat.mark')}>
      <Icon name="clock" size={14} />
      <span>{t('repeat.mark')}</span>
    </span>
  );
}
