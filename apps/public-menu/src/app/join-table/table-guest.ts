/** Who this phone joined the table as. Kept per table, on this phone only. */
export interface TableGuest {
  token: string;
  name: string;
}

const key = (code: string) => `serveiq_table_guest_${code}`;

export function savedGuest(code: string): TableGuest | null {
  try {
    return JSON.parse(localStorage.getItem(key(code)) ?? 'null');
  } catch {
    return null;
  }
}

export function saveGuest(code: string, guest: TableGuest): void {
  try {
    localStorage.setItem(key(code), JSON.stringify(guest));
  } catch {
    // Private browsing: they have still joined, this phone just won't remember.
  }
}
