import { type ReactElement, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavItem } from '../../../ui/v2/shell.js';
import { useFigureParam } from '../entity/url.js';
import { fixTarget } from './live.js';
import type { DataChecklistModel } from './model.js';
import { DataChecklistView } from './View.js';

/**
 * The live Data Checklist inside `ModelPage` (DC-2, ticket 578): `DataChecklistView` with each check's fix button wired by
 * `fixTarget(checkId, model.drill)` — a drill opens its rows through the address, a path through `useNavigate()`. No Undo
 * (nothing stores a fix, ADR 0017 (e)).
 */
export function DataChecklistLive({
  model,
  nav,
  title,
  insights,
}: {
  model: DataChecklistModel;
  nav: NavItem[];
  title: string;
  insights?: ReactNode;
}): ReactElement {
  // The rows behind a check open through the address (`?drawer=figure:`), not DrillOpenContext: this page sits outside
  // the shell that provides it, so "Open the entries" did nothing (link check, 30 Dec).
  const figure = useFigureParam();
  const navigate = useNavigate();
  return (
    <DataChecklistView
      model={model}
      nav={nav}
      title={title}
      insights={insights}
      onFix={(id) => {
        const target = fixTarget(id, model.drill);
        if ('drill' in target) figure.open(target.drill.figure);
        else void navigate(target.to);
      }}
    />
  );
}
