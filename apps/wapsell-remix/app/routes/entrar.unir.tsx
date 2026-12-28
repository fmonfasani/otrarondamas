import { redirect } from 'react-router';

/**
 * SSD-IAM-003 PR 3 — the emailed link that joined the accounts from the work session is gone.
 * Joining is done from the buyer's account in Wapsell (`/cuenta/unir`). Old links go to the panel.
 */
export function loader() {
  return redirect('/panel');
}
