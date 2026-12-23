import { Link, useLocation } from 'react-router-dom';

/** A ticket opened from a PM page knows where it came from, so its Back returns here with the same list (PM9). */
export function TicketLink({
  id,
  children,
  className,
}: {
  id: string;
  children: string;
  /** A kit button look, where the link is the page's action rather than a reference in a row. */
  className?: string;
}) {
  const { pathname, search } = useLocation();
  return (
    <Link to={`/desk/${id}`} state={{ from: `${pathname}${search}` }} className={className}>
      {children}
    </Link>
  );
}
