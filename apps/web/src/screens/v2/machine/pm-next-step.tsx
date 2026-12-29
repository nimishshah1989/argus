import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { ActorContext } from '@uptimo/domain';
import type { PmOccurrenceListReply } from '@uptimo/shared';
import { plantDay } from '../../../ui/v2/format.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { LIST_KEY, movePmDate } from '../pm-dates/api.js';
import { useDayWords } from '../pm-dates/Table.js';
import { pmTabOf, type PmRow } from '../desk/pm-tab/model.js';

/** The machine's PM that needs a hand now: the one being worked, else the first due one this login may start. */
function nextRow(reply: PmOccurrenceListReply, actor: ActorContext): PmRow | null {
  const tab = pmTabOf(reply.items, actor, reply.today);
  return (
    tab.working.find((row) => row.item.ticket !== null) ??
    tab.due.find((row) => row.step === 'start') ??
    null
  );
}

/**
 * The machine page's PM step (coordinator, 23 Dec, on Nimish's "where can he start the PM on machine from"): a PM
 * being worked offers "Fill in the checklist", a due PM this login may start offers "Start the job now", which raises
 * the job and opens it on its checklist. The same rules as PM dates and the Desk's PM tab; nothing when neither applies.
 */
export function PmNextStep({
  reply,
  actor,
}: {
  reply: PmOccurrenceListReply;
  actor: ActorContext | null;
}) {
  const { t, i18n } = useTranslation();
  const day = useDayWords();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const from = { from: `${pathname}${search}` };
  const start = useMutation({
    mutationFn: (id: string) => movePmDate(id, 'start', {}),
    onSuccess: async (moved) => {
      await client.invalidateQueries({ queryKey: LIST_KEY });
      if (moved.ticket) navigate(`/desk/${moved.ticket.id}`, { state: from });
    },
  });
  const row = actor ? nextRow(reply, actor) : null;
  if (!row) return null;
  const job = row.item.ticket;
  const name = row.item.typeName;
  const said = row.step === 'fill' ? 'working' : 'due';
  return (
    <div className="v2-row v2-gap-12 v2-wrap">
      <p className="v2-lede">
        {t(name ? `pmtypes.machine.${said}` : `review.upkeep.pm.${said}`, {
          name,
          day:
            i18n.language === 'en' ? plantDay(row.item.plannedOn, true) : day(row.item.plannedOn),
        })}
      </p>
      {row.step === 'fill' && job ? (
        <Link className="v2-btn v2-btn-primary" to={`/desk/${job.id}`} state={from}>
          {t('pmdates.fillChecklist')}
        </Link>
      ) : (
        <Button primary disabled={start.isPending} onClick={() => start.mutate(row.item.id)}>
          {t('pmdates.move.start')}
        </Button>
      )}
      <ErrorNotice error={start.error instanceof Error ? start.error.message : ''} />
    </div>
  );
}
