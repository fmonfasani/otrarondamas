import { redirect } from 'react-router';

/**
 * SSD-IAM-003 PR 3 (D-IAM3-04) — «¿Cómo querés entrar?» is gone: the work key opens only Wapsell
 * Negocios, and buying is the Wapsell app with its own sign-in. Old links and bookmarks go to the
 * panel (it asks for the sign-in when there is no session).
 */
export function loader() {
  return redirect('/panel');
}

export function action() {
  return redirect('/panel');
}
