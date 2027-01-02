import { useEffect, useState } from 'react';
import { useRouteLoaderData } from 'react-router';
import type { loader } from '~/root';

const BROWSER_TAB = '(display-mode: browser)';

/**
 * Whether this page is open inside one of the Android apps (OR-B4-085). The app's cookie alone does not
 * say it: the apps share their cookies with Chrome, so the same phone's browser carries it too. A
 * browser tab says so itself. Until the page runs, the cookie decides: in doubt, it is the app.
 */
export function useInAndroidApp(): boolean {
  const marked = useRouteLoaderData<typeof loader>('root')?.android ?? false;
  const [inTab, setInTab] = useState(false);
  useEffect(() => {
    if (!marked) return;
    const query = window.matchMedia(BROWSER_TAB);
    const read = () => setInTab(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, [marked]);
  return marked && !inTab;
}
