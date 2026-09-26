/**
 * Seam between alerts and matching: AlertsService calls `runForAlert` after an alert is
 * created. AlertsModule provides a no-op default; the matching module overrides the token.
 */
export const MATCHING_HOOK = Symbol('MATCHING_HOOK');

export interface MatchingHook {
  runForAlert(alertId: string): Promise<unknown>;
}
