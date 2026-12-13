/* eslint-disable i18next/no-literal-string -- icon names, typed unions; every visible word comes from the model */
import type { InboxItem } from '@uptimo/shared/issues-first';
import { ActionStrips } from '../../../ui/v2/action-strip.js';
import { Banner } from '../../../ui/v2/banner.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import type { DashboardModel } from './model.js';
import { Inbox } from './InboxCard.js';
import { Cards } from './Parts.js';
import { SideCards } from './SideCards.js';

/** The Action Center's counts and the way in, urgent when any nudge is high priority; nothing when no nudge is open. */
export function ActionCenter({ note }: { note: DashboardModel['actionCenter'] }) {
  if (!note) return null;
  return (
    <Banner
      tone={note.tone}
      icon="decision"
      {...(note.tag ? { tag: note.tag } : {})}
      title={note.title}
      href={note.href}
      action={note.open}
    >
      {note.text}
    </Banner>
  );
}

/**
 * The page under the header (ADR 0072, wireframe S01): the answer, the action strips, the headline figures, then
 * "What needs you now", the one action inbox with the desk's tickets past their clock, and beside it "Down right now"
 * and "Team load" (ADR 0072 decision 3). Every other figure, table and picture the page had moved to the question
 * page it answers (ADR 0078, `moved.ts`): Where the time goes to the Breakdown explorer, Machine data, the machines
 * failing faster, the pictures and the machines table to the Machines register, the costliest problems to Problem
 * Analysis.
 */
function Body({ model, extra }: { model: DashboardModel; extra?: readonly InboxItem[] }) {
  return (
    <>
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      <ActionStrips strips={model.strips} />
      {model.sections.map((section) => (
        <Cards key={section.id} section={section} />
      ))}
      <div className="v2-grid v2-grid-wide">
        <Inbox items={model.inbox} needs={model.needs} {...(extra ? { extra } : {})} />
        <SideCards down={model.down} teamLoad={model.teamLoad} />
      </div>
      <SourceLine text={model.source} />
    </>
  );
}

/**
 * The Dashboard: the answer first, what needs a person now with the ticket behind each item, and the headline figures
 * with what each covers, its change against 30 days earlier and the rows behind it. A machine, a cell or a person
 * opens in the drawer, which lives in the URL.
 */
export function DashboardView({
  model,
  nav,
  title,
  extra,
}: {
  model: DashboardModel;
  nav: NavItem[];
  title: string;
  /** The seam for the server's inbox items (`GET /api/v1/analytics/insights` `inbox`); none until that lands. */
  extra?: readonly InboxItem[];
}) {
  return (
    <EntityShell nav={nav} title={title}>
      <Body model={model} {...(extra ? { extra } : {})} />
    </EntityShell>
  );
}
