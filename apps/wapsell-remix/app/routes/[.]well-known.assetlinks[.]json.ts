import { androidAssetLinks } from '../utils/android-apps';

/** Android asks for it when an app is installed. A route, because the server hides dot folders. */
export function loader() {
  return Response.json(androidAssetLinks(), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
}
