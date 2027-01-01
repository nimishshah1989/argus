import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { handlers } from '../src/state/commands/registry.js';

const here = (path: string) => new URL(path, import.meta.url);

const COMMAND_FILES = [
  'acknowledge',
  'acknowledge-escalation',
  'assign',
  'cancel',
  'close',
  'confirm-lockout',
  'correct',
  'handback-confirm',
  'handback-dispute',
  'join',
  'late-report',
  'leave',
  'machine-running',
  'machine-stopped',
  'pause',
  'restore',
  'resume',
  'start',
  'transfer',
  'update',
  'upgrade-kind',
].map((name) => `${name}.ts`);

describe('domain registries', () => {
  it('D1: one file per command', () => {
    expect(readdirSync(here('../src/state/commands/')).sort()).toEqual(
      [...COMMAND_FILES, 'index.ts', 'registry.ts'].sort(),
    );
    expect(Object.keys(handlers).sort()).toEqual(
      [
        'acknowledge',
        'acknowledgeEscalation',
        'assign',
        'cancel',
        'close',
        'confirmLockout',
        'correct',
        'handbackConfirm',
        'handbackDispute',
        'join',
        'lateReport',
        'leave',
        'machineRunning',
        'machineStopped',
        'pause',
        'restore',
        'resume',
        'start',
        'transfer',
        'update',
        'upgradeKind',
      ].sort(),
    );
  });

  it('D2: the public API is unchanged', async () => {
    expect(Object.keys(await import('../src/index.js')).sort()).toEqual(
      `ACCESS_MODULES, ACK_CLOCK_STOPS, ACTION_ORDER, ADMIN_FLOOR, CAPABILITIES, CAPABILITY_KEYS, CLOCK_MINUTES_FROM, CLOCK_TRIGGER, COMPUTERS, CRITICAL_DAYS, DEFAULT_GRANTS, ESCALATION_DEFAULTS, FIGURES, FIGURE_KEYS, FORECAST_MODEL, LOCKOUT_EVENT_TYPES, PM_CAP, PM_WORKING_DAYS, SETUP_ONLY_CAPABILITIES, SlaInputError, TransitionError, acknowledge, acknowledgeEscalation, acknowledgeRefusal, actionCenterBoard, addBusinessMinutes, addMonths, annualReport, apply, asksSignoff, assertWorking, assign, availableActions, breakdownPdfNeedsCell, businessMinutesBetween, canAcknowledge, canActionsBoard, canAnalytics, canAnswerHandback, canAnswerHandbackAtAll, canAskManual, canBreakdownPdf, canCancel, canCancelAtAll, canClose, canCloseEmergency, canCorrect, canDayReport, canExportAudit, canIssueSpares, canLateReport, canLiveBoard, canLogTravel, canManageAccess, canManageFloorPhones, canManageManuals, canManageSpares, canManageSupportAccess, canMoney, canRaise, canRaiseEmergency, canReadAudit, canRespondEmergency, canRestore, canSeeDiagnosis, canSeeFailedJobs, canSeeSpares, canSeeTeamTravel, canSetEmergencyChain, canSetFloorRules, canSetTravelRates, canSettingsAi, canSettingsLists, canSettingsPeople, canSettingsSla, canSetupFill, canSpeak, canTeamDayReport, canViewFloorPhones, canWork, cancel, capabilitiesOf, cellText, chainAcknowledged, clampAt, cleanGrants, clockMinutes, close, closeSegments, comparePair, computePmCompliance, computeSeverity, confirmLockout, correct, countsOnClock, currentSignoff, dataAsOf, dayReportReach, dayScore, defaultSeverityMatrix, effectivePmPlan, endOfTerm, eventsSinceLastTransfer, figures, fileNumber, findHeadings, frozenForMonth, grantsFor, handbackConfirm, handbackDispute, handbackOwnOnly, has, inspectionProblem, isCapability, isCriticalCandidate, isLow, isSetupOnly, join, lastEventAt, lateReport, leave, levelCovers, levelOf, machineAverageDowntime, machineRunning, machineStopped, mappingProblem, mayAcknowledgeLevel, monthActuals, monthlyReport, namesInReportText, nextRef, nextSeq, offersAcknowledge, outcomeFor, passwordProblem, pause, pendingEscalationLevels, personMinutes, plantDay, plantDayStart, pmCalendar, pmDayChecks, pmRounds, pmSuggestDate, pmWorkingDayFrom, projectHandbackTimer, projectPauseTimer, projectSlaTimers, qty3, raiseTicket, readStockRows, recordPastBreakdown, recordedYears, remainingSlaMinutes, reopenEpisode, repeatAfterMinutes, restore, resume, run, runWith, searchFixes, searchScope, seesAllNeedReport, severityAtLeast, shortBy, signoffTurnaround, slaBreached, spareKey, spareWaitMinutes, standingLockoutConfirmations, start, stockNow, suggestMapping, suggestMatches, transfer, transition, update, upgradeKind, withLevel, workbookSheets, workersAfterResume`.split(
        ', ',
      ),
    );
  });

  it('D3: permissions are one file per area', () => {
    expect(readdirSync(here('../src/permissions/'))).toEqual([
      'capabilities.ts',
      'settings.ts',
      'ticket.ts',
      'views.ts',
    ]);
  });
});
