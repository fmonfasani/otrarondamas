import type { LoaderFunctionArgs } from 'react-router';
import { androidAssetLinks, SITE_APP } from '../utils/android-apps';
import { separated, sitioOf } from '../services/sitio.server';

/**
 * Android asks for it when an app is installed. A route, because the server hides dot folders.
 * SSD-IAM-003: once each app has its own site, each site names only its own app.
 */
export function loader({ request }: LoaderFunctionArgs) {
  const only = separated() ? SITE_APP[sitioOf(request)] : undefined;
  return Response.json(androidAssetLinks(undefined, only), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
}
