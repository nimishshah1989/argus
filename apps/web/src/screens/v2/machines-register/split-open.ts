import { createContext } from 'react';

/** What a split row's button does (Bhaven's review row 31): the live register opens the drill-down page; elsewhere nothing. */
export const SplitOpen = createContext<((id: string) => void) | undefined>(undefined);
