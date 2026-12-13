import type { ReactNode } from 'react';

/** The signed-in person, when the app runs with cloud accounts. Absent in local mode. */
export interface AppAccount {
  email: string;
  username: string;
  isAdmin: boolean;
  /** Profile picture as a small data URL. */
  photo?: string;
  onChangePhoto: (file: File) => Promise<void>;
  onRemovePhoto: () => Promise<void>;
  onSignOut: () => void;
  /** Small "saved / saving" indicator. */
  statusSlot?: ReactNode;
  /** The user approval page, for administrators. */
  renderUsersPage?: (lang: 'th' | 'en') => ReactNode;
}
