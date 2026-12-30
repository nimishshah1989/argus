import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons.js';
import { AppLink } from './ref-link.js';

/**
 * The three tiers every action wears (ADR 0150), the same on every screen:
 * - `primary`: the one thing the card or step is for (Save, Close the ticket). Filled accent. One per card.
 * - `secondary`: a key action that opens or takes something away (Show the rows behind, See the machines, Download
 *   PDF, Export Excel). Action ink on the action tint, with its icon.
 * - `tertiary`: a quiet helper beside content (Show the numbers, More). Action ink, no box until hovered.
 * `ghost` is the neutral button for Cancel and Back. Underlined text is for links inside a sentence only.
 */
export type ButtonTier = 'primary' | 'secondary' | 'tertiary' | 'ghost';

const TIER: Record<ButtonTier, string> = {
  primary: 'v2-btn v2-btn-primary',
  secondary: 'v2-btn v2-btn-secondary',
  tertiary: 'v2-btn v2-btn-tertiary',
  ghost: 'v2-btn v2-btn-ghost',
};

/** The class list of a tier, for a control the kit does not draw itself (a router link). */
export const tierClass = (tier: ButtonTier, small = false): string =>
  small ? `${TIER[tier]} v2-btn-small` : TIER[tier];

/** A v2 button, 44 px tall (36 when `small`), pressing to 0.97, in one of the three tiers. */
export function Button({
  primary = false,
  tier,
  icon,
  small = false,
  disabled = false,
  onClick,
  children,
}: {
  /** Shorthand for `tier="primary"`. */
  primary?: boolean;
  /** Which tier; without it the button is `primary` when asked, else the neutral `ghost`. */
  tier?: ButtonTier;
  /** The icon before the words. */
  icon?: IconName;
  small?: boolean;
  /** A press does nothing and the button says so (the move in flight). */
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={tierClass(tier ?? (primary ? 'primary' : 'ghost'), small)}
      disabled={disabled}
      onClick={onClick}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

/** A button that goes to another page or file: the same tiers, a real link underneath (so it keeps the link role). */
export function LinkButton({
  href,
  tier = 'ghost',
  icon,
  small = false,
  children,
}: {
  href: string;
  tier?: ButtonTier;
  icon?: IconName;
  small?: boolean;
  children: ReactNode;
}) {
  return (
    <AppLink className={tierClass(tier, small)} href={href}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </AppLink>
  );
}

/** The icon a download wears from its file name or address: a sheet for Excel, a printed page for a PDF. */
export const downloadIcon = (href: string): IconName =>
  /\.pdf\b|[?&/]pdf\b|format=pdf/i.test(href)
    ? 'reports'
    : /xlsx|excel|csv/i.test(href)
      ? 'sheet'
      : 'download';

/**
 * The page's action slot (ADR 0150): one row at the top of every report-like page. Its context (the period, the date
 * the records run to) on the left; on the right, always in this order, the rows behind the page, then its downloads.
 * Every page puts these here and nowhere else, so a reader finds them without looking.
 */
export function PageActions({ context, children }: { context?: ReactNode; children: ReactNode }) {
  return (
    <div className="v2-page-actions" data-slot="page-actions">
      <div className="v2-page-actions-context">{context}</div>
      <div className="v2-page-actions-end">{children}</div>
    </div>
  );
}
