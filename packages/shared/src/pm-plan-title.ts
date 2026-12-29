/**
 * The title of a machine's full-PM plan (ADR 0362). A company that has typed its PM plan's form number (setting
 * `audit.forms.pm.formNo`) gets "Preventive maintenance (<number>)", the title Cosmos's stored plans carry and the
 * key `pnpm pm:dates` finds them by; any other company gets the plain title, never another company's number.
 */
export const PM_PLAN_TITLE = 'Preventive maintenance';

export function pmPlanTitle(formNo?: string | null): string {
  const number = formNo?.trim();
  return number ? `${PM_PLAN_TITLE} (${number})` : PM_PLAN_TITLE;
}
