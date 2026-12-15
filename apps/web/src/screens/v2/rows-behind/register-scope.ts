/**
 * One register page's machines in the drawer (Machines register, 15 Dec 2026): `registers:register:conv` names the
 * registers figure and the page, so "See the machines" on Conventional opens only the Conventional machines and not
 * every machine of every register. A page that prints no list of its machines keeps the plain `registers` address.
 */
const PREFIX = 'registers:register:';

export const registerAddress = (page: string): string => `${PREFIX}${page}`;

/** The register page a drawer address names; null for any other address. */
export const parseRegister = (address: string): string | null =>
  address.startsWith(PREFIX) && address.length > PREFIX.length
    ? address.slice(PREFIX.length)
    : null;
