/** Small helpers shared by the guest screens. */

/** Same shape the backend issues: 5 characters for a table, SVQ-XXXX-XXX for takeaway. */
const TRACKING_CODE = /^(?:SVQ-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{3}|[A-HJ-NP-Z2-9]{5})$/;

export const TRACKING_CODE_HINT = 'Check the code and try again. It looks like A7KM3 or SVQ-A7KM-3PX.';

export function parseTrackingCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return TRACKING_CODE.test(code) ? code : null;
}

export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Identifies this browser tab to the waiter-call endpoints. The backend only
 * lets the device that made a call read it back or cancel it.
 */
export function guestSessionId(): string {
  const KEY = 'serveiq_guest_session';
  let id = sessionStorage.getItem(KEY);
  if (!id) {
    id = randomId();
    sessionStorage.setItem(KEY, id);
  }
  return id;
}

export function httpStatus(err: unknown): number {
  const e = err as { status?: number; statusCode?: number } | null;
  return e?.status ?? e?.statusCode ?? 0;
}

/** A failure the guest can act on, instead of "Http failure response for…". */
export function friendlyError(err: unknown): unknown {
  const status = httpStatus(err);
  if (status === 0) {
    return { message: 'No connection. Check your internet and try again.' };
  }
  if (status === 429) {
    return { message: 'Too many tries in a short time. Wait a minute, then try again.' };
  }
  if (status >= 500) {
    return { message: 'The restaurant’s system did not respond. Please try again, or ask a member of staff.' };
  }
  return err;
}

/** Orders the kitchen will not make. They are not waited for or paid for. */
export const DROPPED = ['declined', 'cancelled'];
