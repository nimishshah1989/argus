import type { MouseEvent, ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';

/** A page of this app (not an outside address, not an API download): the router opens it without reloading. */
export const inApp = (href: string): boolean =>
  href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/api/');

const keepRow = (e: MouseEvent): void => e.stopPropagation();

/**
 * A reference in a table cell (a ticket ref in a machine's breakdown history). Inside the app it is a router link, so
 * the page it opens has this one behind it and its Back returns here, named (link check, 30 Dec: a plain link reloaded
 * the app, and the ticket's Back said "Open tickets" and went to the Desk). Outside a router it stays a plain link.
 */
export function RefLink({ href, children }: { href: string; children: ReactNode }) {
  const routed = useInRouterContext();
  return routed && inApp(href) ? (
    <Link className="v2-ref" to={href} onClick={keepRow}>
      {children}
    </Link>
  ) : (
    <a className="v2-ref" href={href} onClick={keepRow}>
      {children}
    </a>
  );
}
