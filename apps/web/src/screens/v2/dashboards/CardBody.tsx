import { useTranslation } from 'react-i18next';
import type { MessageKey } from '@uptimo/shared/i18n';
import { DashChart, DashNumber, DashQuiet } from '../../../ui/v2/dash-grid.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { RankedBars } from '../../../ui/v2/ranked-bars.js';
import type { CardBody } from './card.js';

/** One renderer per kind of card, each from the kit (ADR 0120): a number, a ranked list, a table, a chart, a finding. */
export function CardBodyView({ body }: { body: CardBody }) {
  const { t } = useTranslation();
  switch (body.kind) {
    case 'number':
      return <DashNumber value={body.value} label={body.label} sub={body.sub} />;
    case 'ranked':
      return <RankedBars rows={body.rows} label={body.label} />;
    case 'table':
      return <EngineTable table={body.table} headed />;
    case 'trend':
    case 'chart':
      return <DashChart spec={body.spec} aria={body.aria} />;
    case 'finding':
      return (
        <p className="v2-dash-finding">
          <strong>{body.title}</strong>
          <span>{body.sentence}</span>
        </p>
      );
    case 'quiet':
      return <DashQuiet>{body.line}</DashQuiet>;
    default:
      return <DashQuiet>{t(`dsh.why.${body.why}` as MessageKey)}</DashQuiet>;
  }
}
