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

/**
 * The key Google signs each app with on Play (Play Console › Protegido con Play › Firma de apps ›
 * «Clave de firma de la app», clave clásica, SHA-256). The apps installed from Play carry these:
 * without them, Android does not take the app as the site's, and its notifications and links
 * open outside it.
 */
const PLAY_KEY_CLIENTE =
  'C0:3C:C2:03:16:D0:35:6E:86:81:BF:E7:74:AF:FA:DA:77:F3:60:78:D1:4E:5C:61:09:42:49:31:7D:37:90:A2';
const PLAY_KEY_NEGOCIOS =
  'F2:D9:E5:C2:6F:BA:12:87:05:2B:D2:8D:C0:65:D4:BA:0B:7C:7A:22:57:D5:DD:3F:49:AC:AB:BD:10:E2:EC:68';
/** The one Play Console's own «JSON de Digital Asset Links» names for com.wapsell.app. */
const PLAY_JSON_CLIENTE =
  '95:08:91:B6:34:B2:FD:E3:26:4F:08:F8:95:A3:A3:F8:CC:D2:AC:0A:CD:DC:99:1A:51:BE:7C:54:0C:3B:C9:40';
/**
 * The certificate Play delivers Wapsell Negocios with (Play Console › Firma de apps ›
 * deployment_cert.der). The phones carry this one, not PLAY_KEY_NEGOCIOS: without it Negocios 1.0.29
 * still showed the address bar on negocios.wapsell.com (Owner, 2026-12-28).
 */
const PLAY_DEPLOYMENT_NEGOCIOS =
  'FF:0D:1D:57:67:56:4F:9E:77:26:52:63:B3:BE:81:C0:B8:EA:9C:56:52:71:2A:2A:9E:78:89:CE:AC:71:01:CA';

const APPS: { packageName: string; fingerprints: string[] }[] = [
  {
    packageName: 'com.wapsell.app',
    fingerprints: [PLAY_KEY_CLIENTE, PLAY_JSON_CLIENTE, UPLOAD_KEY],
  },
  { packageName: 'com.wapsell.negocios', fingerprints: [PLAY_KEY_NEGOCIOS, PLAY_DEPLOYMENT_NEGOCIOS, UPLOAD_KEY] },
];

/** SSD-IAM-003 — the app each site belongs to, once Wapsell Negocios has its own site. */
export const SITE_APP = { clientes: 'com.wapsell.app', negocios: 'com.wapsell.negocios' } as const;

/**
 * The statements a site publishes. With the two sites separated, each one names only its own
 * app: Wapsell Negocios never opens the customers' site as if it were its own, nor the other way.
 */
export function androidAssetLinks(apps = APPS, only?: string) {
  return apps
    .filter((app) => !only || app.packageName === only)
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
