/** Where the travel claim pages live (ADR 0420): light, so the Desk links them without loading the pages. */
export const TRAVEL_PATH = '/desk/travel';
export const TRAVEL_TEAM_PATH = '/desk/travel/team';
export const travelClaimPath = (id: string) => `/desk/travel/claims/${id}`;
