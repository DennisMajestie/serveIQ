import { randomId } from '../shared/guest';

const KEY = 'serveiq_payer_key';
let memory = '';

/**
 * Proves to the server that a payment was started on this phone, so only this
 * phone can reopen or stop it. Kept in localStorage because some payment pages
 * come back in a new browser tab.
 */
export function payerKey(): string {
  try {
    let key = localStorage.getItem(KEY);
    if (!key) {
      key = randomId();
      localStorage.setItem(KEY, key);
    }
    return key;
  } catch {
    // Private browsing. It lasts until the page is closed.
    return (memory ||= randomId());
  }
}

const left = (code: string) => `serveiq_paying_${code}`;

/** This phone has just gone to the payment page. */
export function markLeft(code: string): void {
  try {
    localStorage.setItem(left(code), String(Date.now()));
  } catch {
    // The page then asks "did you finish?" instead of checking by itself.
  }
}

/** True once, when the guest has come back from a payment page. */
export function justReturned(code: string): boolean {
  try {
    const at = Number(localStorage.getItem(left(code)));
    const age = Date.now() - at;
    // On a slow network this page is still here for a few seconds after leaving.
    if (!at || age < 5000) return false;
    localStorage.removeItem(left(code));
    return age < 60 * 60 * 1000;
  } catch {
    return false;
  }
}
