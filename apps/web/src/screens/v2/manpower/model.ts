import type { Takeaways } from '../../../ui/v2/takeaway.js';
import type { PrintedPageModel } from '../printed-page/page-model.js';
import type { FixSignal } from '../fix-signals.js';
import type { TeamExplore, TeamFix } from './fix.js';

/**
 * Manpower: the engine's page as printed, plus the words of the Specialization card's category/code toggle. The engine
 * sends only the category form; the code form says "Not computed yet", as v1's did.
 */
export type ManpowerModel = PrintedPageModel & {
  /**
   * ADR 0035: `people`, `pm-jobs`, `pm-hours`, `specialization`, `monthly-count`, `monthly-hours`, each over every row of
   * its table (not the page shown), the PLANT TOTAL row and dash cells left out.
   */
  takeaways?: Takeaways;
  /**
   * ADR 0072 layers 2 and 3: the Fix-first signals (a plain list; a new figure adds its own and the page keeps the three
   * heaviest), the one chart with its measure switch, and the words around them. Every table, figure and the engine's
   * chart stay behind "All the numbers".
   */
  issues: {
    /** The breach counts the verdict names (S10 wireframe): see `TeamFix.verdict`. */
    verdict: TeamFix['verdict'];
    signals: FixSignal[];
    explore: TeamExplore | null;
    title: string;
    sub: string;
    allNormal: string;
    /** People on the Team table: under two, nobody was compared, so the page says that instead of all-normal. */
    people: number;
    notEnough: string;
    allNumbers: string;
  };
  specialization: {
    /** The engine's own title of the table that sits behind the toggle. */
    table: string;
    toggle: string;
    category: string;
    code: string;
    notComputed: string;
  };
};
