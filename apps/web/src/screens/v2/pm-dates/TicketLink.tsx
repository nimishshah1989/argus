import { Link, useLocation } from 'react-router-dom';

/** A ticket opened from a PM page knows where it came from, so its Back returns here with the same list (PM9). */
export function TicketLink({ id, children }: { id: string; children: string }) {
  const { pathname, search } = useLocation();
  return (
    <Link to={`/desk/${id}`} state={{ from: `${pathname}${search}` }}>
      {children}
    </Link>
  );
}
