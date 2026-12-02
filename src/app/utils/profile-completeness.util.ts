/**
 * BK-40: the backend refuses a booking/personalized/time-proposal request from an incomplete
 * profile with this exact message (BerlizConstants.PROFILE_INCOMPLETE on the backend -- kept in
 * sync by hand, there is no shared-constants build step between the two repos). Matched on
 * leading text rather than a status code because the failure actions across these flows only
 * carry the extracted message string, not the raw HTTP error.
 *
 * GN-27 (landed after BK-40) made GlobalExceptionHandler append " Reference: ERR-XXXXXXXX" to
 * every 403's message, so an exact-equality check here silently stopped matching -- this flow's
 * "complete your profile" prompt never showed again, just the generic error. startsWith survives
 * any trailing suffix the handler adds.
 */
export const PROFILE_INCOMPLETE_MESSAGE = 'Add your name and a profile photo before sending a request.';

export function isProfileIncompleteError(message: string | null | undefined): boolean {
  return !!message && message.startsWith(PROFILE_INCOMPLETE_MESSAGE);
}
