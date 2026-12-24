/**
 * The Android apps this site says are its own (`apps/android`). Without this, Android shows the
 * address bar on top of the app and does not open the site's links in it.
 *
 * The fingerprints are public; the keys are not here. Each app has two: the key it is uploaded with
 * and the one Google signs it with, which Play Console shows after the first upload.
 */
/** The Owner's upload key, the same for both apps (`apps/android/crear-clave.ps1`). */
const UPLOAD_KEY =
  'B2:2A:3A:9D:5F:45:B0:11:25:38:54:7C:E0:70:BF:E5:04:0E:B0:5E:05:E5:46:9A:96:F6:48:B5:F9:C5:C2:D7';

const APPS: { packageName: string; fingerprints: string[] }[] = [
  { packageName: 'com.wapsell.app', fingerprints: [UPLOAD_KEY] },
  { packageName: 'com.wapsell.negocios', fingerprints: [UPLOAD_KEY] },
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
