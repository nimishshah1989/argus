/* eslint-disable i18next/no-literal-string -- icon names only; every visible word goes through t() */
import type { ReactNode } from 'react';
import type { CommandAction, Ticket } from '../../../api.js';
import { Icon } from '../../../ui/v2/icons.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Skeleton } from '../../../ui/v2/screen-states.js';
import { ListCard, PlainRow, TicketRow } from './parts.js';
import type { MineCard, MineModel } from './team-model.js';
import { shownRef } from '../ticket-ref.js';

export type MineViewProps = {
  model: MineModel;
  /** A quick command is sending: the quick buttons are disabled. */
  pending: boolean;
  onQuick: (ticket: Ticket, action: CommandAction) => void;
  /** The "Day report" link was pressed (the Page downloads it with the sign-in token). */
  onDayReport: () => void;
  /** The last download failed: "Could not download the day report." under the link. */
  dayReportFailed: boolean;
  /** Drawn after the report button: the Page's "Find a fix" (Bhaven's review row 86), a router link. */
  tools?: ReactNode;
};

function Cards({
  cards,
  model,
  pending,
  onQuick,
}: {
  cards: MineCard[];
  model: MineModel;
  pending: boolean;
  onQuick: MineViewProps['onQuick'];
}) {
  if (cards.length === 0) return <p className="v2-sub">{model.words.none}</p>;
  return (
    <ul className="v2-desk-rows">
      {cards.map((card) => (
        <TicketRow
          key={card.ticket.id}
          ticket={card.ticket}
          now={model.now}
          machine={card.machine}
          names={model.names}
          quick={card.quick}
          pending={pending}
          onQuick={onQuick}
        />
      ))}
    </ul>
  );
}

/**
 * The Mine tab (S28; Bhaven's review row 78, the phone app's order): Download my day report first, then In progress
 * and Waiting (rows with their quick button) and Closed last 30 days. The Shell's header carries the title.
 */
/** Closed in the last 30 days: plain rows, each opening its ticket. */
function ClosedList({ model }: { model: MineViewProps['model'] }) {
  const { words } = model;
  return (
    <ListCard title={words.closed}>
      {model.closed.length === 0 ? (
        <p className="v2-sub">{words.none}</p>
      ) : (
        <ul className="v2-desk-rows">
          {model.closed.map((row) => (
            <PlainRow
              key={row.id}
              id={row.id}
              title={shownRef(row.ref)}
              lines={[row.machine, row.detail]}
              time={row.time}
            />
          ))}
        </ul>
      )}
    </ListCard>
  );
}

export function MineView({
  model,
  pending,
  onQuick,
  onDayReport,
  dayReportFailed,
  tools,
}: MineViewProps): ReactNode {
  const { words } = model;
  if (model.state === 'loading') return <Skeleton />;
  if (model.state === 'error') return <Notice tone="loss" title={model.error ?? ''} />;
  return (
    <>
      <section aria-label={words.dayReport} className="v2-desk-tools">
        <a
          href={model.dayReport.href}
          download
          aria-label={words.dayReport}
          onClick={(event) => {
            event.preventDefault();
            onDayReport();
          }}
          title={words.dayReportSub}
          className="v2-btn v2-btn-secondary v2-desk-report"
        >
          <Icon name="download" size={24} />
          <span>
            <b>{words.dayReport}</b>
            <small>{words.dayReportSub}</small>
          </span>
        </a>
        {tools}
      </section>
      {dayReportFailed && <Notice tone="loss" title={words.dayReportError} />}
      {model.empty && <p className="v2-lede">{model.empty}</p>}
      <div className="v2-desk-queues">
        <ListCard title={words.inProgress}>
          <Cards cards={model.inProgress} model={model} pending={pending} onQuick={onQuick} />
        </ListCard>
        <ListCard title={words.waiting}>
          <Cards cards={model.waiting} model={model} pending={pending} onQuick={onQuick} />
        </ListCard>
        <ClosedList model={model} />
      </div>
    </>
  );
}
