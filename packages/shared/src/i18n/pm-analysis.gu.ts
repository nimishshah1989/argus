import { pmAnalysisEn } from './pm-analysis.en.js';
import { gujarati } from './blank.js';

// The menu tab is translated (the rail shows every entry in Gujarati); the rest falls back to English until a sweep.
export const pmAnalysisGu = gujarati(pmAnalysisEn, { 'ashell.tab.pmAnalysis': 'પીએમ વિશ્લેષણ' });
