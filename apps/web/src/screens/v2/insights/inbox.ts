import type { InboxItem as ServerItem } from '@uptimo/domain/insights';
import type { InboxItem } from '@uptimo/shared/issues-first';
import { personChip } from '../printed-page/printed.js';

/**
 * The server's inbox items (`GET /analytics/insights` `inbox`) as Today's `InboxItem`s, for the inbox seam
 * (`inboxOf(own, extra)`). The server names a machine by its id and its code; Today's chips and links use the code, so
 * no engine id reaches the screen: a machine link is rewritten to the machine's code, and a link to a machine the item
 * does not name goes to the Machines register instead. A person is named by name; a ticket keeps its id (the desk's).
 */
const TITLE_MAX = 120;
const WHY_MAX = 200;

const clip = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

const MACHINE_PATH = /^\/analytics\/machines\/([^/?#]+)$/;
const REGISTER = '/analytics/machines?screen=registers';

function entitiesOf(item: ServerItem): InboxItem['entities'] {
  return item.entities.flatMap((e): InboxItem['entities'] => {
    if (e.kind === 'machine') return e.label ? [{ kind: 'machine', id: e.label }] : [];
    if (e.kind === 'person') return e.label ? [{ kind: 'person', id: personChip(e.label).id }] : [];
    return e.id ? [{ kind: 'ticket', id: e.id }] : [];
  });
}

/** The item's link with any machine id swapped for its code. */
function linkOf(item: ServerItem): string {
  const to = item.action.destination;
  const machine = MACHINE_PATH.exec(to)?.[1];
  if (machine === undefined) return to.startsWith('/') ? to : REGISTER;
  const code = item.entities.find((e) => e.kind === 'machine' && e.id === machine)?.label;
  return code ? `/analytics/machines/${encodeURIComponent(code)}` : REGISTER;
}

export function insightInbox(items: readonly ServerItem[]): InboxItem[] {
  return items.map((item) => ({
    id: `insight:${item.id}`,
    kind: item.kind,
    tone: item.tone,
    entities: entitiesOf(item),
    title: clip(item.title, TITLE_MAX),
    why: clip(item.why, WHY_MAX),
    size: {
      hoursMonth: item.size.hoursMonth === null ? null : Math.max(0, item.size.hoursMonth),
      rupeesYear: item.size.rupeesYear === null ? null : Math.max(0, item.size.rupeesYear),
    },
    action: { label: clip(item.action.label, 60), to: linkOf(item) },
    owner: item.owner,
    status: item.status,
    source: item.source,
  }));
}
