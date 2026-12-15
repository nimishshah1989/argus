import { yearsChoice, type DashboardItem } from '@uptimo/shared';
import type { Role } from '../types.js';
import { widgetOf } from './catalogue.js';
import {
  GRID_COLUMNS,
  MIN_SIZE,
  WIDGET_FILTERS,
  type WidgetDef,
  type WidgetFilter,
  type WidgetKind,
} from './types.js';

/** May this role see the card? The one check the server makes for every card it sends, whoever owns the dashboard. */
export const mayOpen = (widget: WidgetDef, role: Role): boolean => widget.roles.includes(role);

/** Why a card cannot be saved. */
export type ItemProblem = 'widget' | 'shape' | 'forbidden' | 'size' | 'grid' | 'filter';

const MOST_ROWS = 50;
const MOST_POSITION = 60;

function filterOk(key: WidgetFilter, value: unknown): boolean {
  if (key === 'years') return yearsChoice(value) !== null;
  if (key === 'series') return typeof value === 'string' && value.trim() !== '';
  if (!Number.isInteger(value)) return false;
  const n = value as number;
  return key === 'rows' ? n >= 1 && n <= MOST_ROWS : n >= 0 && n <= MOST_POSITION;
}

/**
 * The first thing wrong with a card `role` wants to save, or null: an unknown widget, a shape it cannot take, a card
 * the role may not see, a size under the shape's smallest, a place off the grid, or a filter the widget does not have.
 */
export function itemProblem(item: DashboardItem, role: Role): ItemProblem | null {
  const widget = widgetOf(item.widget);
  if (!widget) return 'widget';
  if (!widget.shapes.some((each) => each.kind === item.shape)) return 'shape';
  if (!mayOpen(widget, role)) return 'forbidden';
  const least = MIN_SIZE[item.shape as WidgetKind];
  // Whole cells only, on the grid: the schema says the same, and this must not pass a card the schema refuses.
  const whole = [item.x, item.y, item.w, item.h].every((n) => Number.isInteger(n) && n >= 0);
  if (!whole || item.x + item.w > GRID_COLUMNS) return 'grid';
  if (item.w < least.w || item.h < least.h) return 'size';
  for (const [key, value] of Object.entries(item.scope)) {
    const known = (WIDGET_FILTERS as readonly string[]).includes(key);
    if (!known || !widget.filters.includes(key as WidgetFilter)) return 'filter';
    if (!filterOk(key as WidgetFilter, value)) return 'filter';
  }
  return null;
}

/**
 * The cards of a dashboard that `role` may see, and how many were left out. A card whose widget the catalogue no
 * longer has is left out too and not counted: it is gone for everyone, not withheld from this reader.
 */
export function visibleItems(
  items: readonly DashboardItem[],
  role: Role,
): { items: DashboardItem[]; omitted: number } {
  const kept: DashboardItem[] = [];
  let omitted = 0;
  for (const item of items) {
    const widget = widgetOf(item.widget);
    if (!widget) continue;
    if (mayOpen(widget, role)) kept.push(item);
    else omitted += 1;
  }
  return { items: kept, omitted };
}

/** Who sets the dashboard a whole role opens to, for the plant: the admin (ADR 0120 decision 5). */
export const maySetRoleDashboards = (role: Role): boolean => role === 'admin';
