import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';

/** A page of this app (not an outside address, not an API download): the router opens it without reloading. */
export const inApp = (href: string): boolean =>
  href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/api/');

type AppLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  children: ReactNode;
};

/**
 * A link to another page. Inside the app it is a router link, so the page it opens has this one behind it and that
 * page's Back returns here, named (link check, 30 Dec: a plain link reloaded the whole app and left nothing behind).
 * Outside addresses, API downloads, and markup drawn outside a router stay plain links.
 */
export function AppLink({ href, children, ...rest }: AppLinkProps) {
  const routed = useInRouterContext();
  return routed && inApp(href) ? (
    <Link {...rest} to={href}>
      {children}
    </Link>
  ) : (
    <a {...rest} href={href}>
      {children}
    </a>
  );
}

const keepRow = (e: MouseEvent): void => e.stopPropagation();

/** A reference in a table cell (a ticket ref in a machine's breakdown history): an `AppLink` that leaves the row alone. */
export function RefLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <AppLink className="v2-ref" href={href} onClick={keepRow}>
      {children}
    </AppLink>
  );
}
