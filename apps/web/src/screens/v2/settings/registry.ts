import { lazy, type ComponentType } from 'react';
import type { PlantPage } from './pages.js';
import { CompanyView } from './CompanyView.js';
import { SetupView } from '../setup/View.js';
import { JobsView } from './JobsView.js';
import { AccessView } from '../settings-access/View.js';
import { AuditView } from '../settings-audit/View.js';
import { AuditPackView } from '../audit-pack/View.js';
import { GlossaryView, ListsView, ProfileView } from '../settings-lists/View.js';
import { LoginsView, PeopleView } from '../settings-people/View.js';
import { GroupsView, MachinesView, ShiftsView } from '../settings-plant/View.js';
import { LadderView, PmPlansView, RegistersView, RosterView } from '../settings-upkeep/View.js';
import { PmTypesView } from '../pm-types/View.js';
import { FaultLearningView } from '../fault-learning/View.js';
import { ApprovalsView } from '../approvals/View.js';
import { TravelRatesView } from '../travel/RatesView.js';

/**
 * The v2 view of each plant settings page (ADR 0046 d3). Each
 * ticket adds its lines under its own comment only, so two tickets never edit the same line.
 */
export const V2_VIEWS: Record<Exclude<PlantPage, 'home'>, ComponentType> = {
  // S70
  setup: SetupView,
  // S26-1
  jobs: JobsView,
  // S26-2
  machines: MachinesView,
  groups: GroupsView,
  shifts: ShiftsView,
  // S26-3
  'pm-plans': PmPlansView,
  // ADR 0278
  'pm-types': PmTypesView,
  registers: RegistersView,
  roster: RosterView,
  ladder: LadderView,
  // S26-4
  people: PeopleView,
  logins: LoginsView,
  // S65
  access: AccessView,
  // S87
  approvals: ApprovalsView,
  // ADR 0420
  'travel-rates': TravelRatesView,
  // S26-5
  audit: AuditView,
  'audit-pack': AuditPackView,
  // S26-6
  lists: ListsView,
  glossary: GlossaryView,
  'analytics-profile': ProfileView,
  // S26-7
  company: CompanyView,
  // ADR 0331
  'fault-learning': FaultLearningView,
  // Lazy: it holds the whole Gujarati catalogue, which no other page start should parse (speed, 21 Dec).
  translations: lazy(() =>
    import('./TranslationsView.js').then((module) => ({ default: module.TranslationsView })),
  ),
};
