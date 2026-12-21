/**
 * The figures reads a screen makes (ADR 0262): the light part (`?part=light`) and each heavy figure it draws
 * (`?part=<key>`). A stub that answers them all with the whole reply gives the screen every figure, as before the
 * split. A read for another date (`?asOf=`), for years (`?years=`) or the version check (`?only=`) is not one of them.
 */
export const FIGURES_READ = (url: URL): boolean =>
  url.pathname === '/api/v1/analytics/figures' &&
  [...url.searchParams.keys()].every((key) => key === 'part');

/** The page's light read (`?part=light`): every figure but the heavy ones, ids packed (unpack with `unpackIds`). */
export const LIGHT_READ = (url: string): boolean => {
  const parsed = new URL(url);
  return (
    parsed.pathname === '/api/v1/analytics/figures' && parsed.searchParams.get('part') === 'light'
  );
};
