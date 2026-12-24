/**
 * The Android apps this site says are its own (`apps/android`). Without this, Android shows the
 * address bar on top of the app and does not open the site's links in it.
 *
 * The fingerprints are public; the keys are not here. Each app has two: the key it is uploaded with
 * and the one Google signs it with, which Play Console shows after the first upload.
 */
const APPS: { packageName: string; fingerprints: string[] }[] = [
  { packageName: 'com.wapsell.app', fingerprints: [] },
  { packageName: 'com.wapsell.negocios', fingerprints: [] },
];

export function androidAssetLinks(apps = APPS) {
  return apps
    .filter((app) => app.fingerprints.length > 0)
    .map((app) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: app.packageName,
        sha256_cert_fingerprints: app.fingerprints,
      },
    }));
}
