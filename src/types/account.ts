import type { ReactNode } from 'react';

/** The signed-in person, when the app runs with cloud accounts. Absent in local mode. */
export interface AppAccount {
  email: string;
  displayName: string;
  isAdmin: boolean;
  onSignOut: () => void;
  /** Small "saved / saving" indicator. */
  statusSlot?: ReactNode;
  /** The user approval page, for administrators. */
  renderUsersPage?: (lang: 'th' | 'en') => ReactNode;
}
