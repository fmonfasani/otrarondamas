import { afterEach, describe, expect, it } from 'vitest';
import { loader } from '../app/routes/[.]well-known.assetlinks[.]json';
import { androidAssetLinks } from '../app/utils/android-apps';

const FINGERPRINT = Array(32).fill('AB').join(':');
const at = (url: string) =>
  loader({ request: new Request(url), params: {}, context: {} } as unknown as Parameters<typeof loader>[0]);

describe('the Android apps of the site', () => {
  it('names each app with its fingerprints, and leaves out the ones without a key', () => {
    expect(
      androidAssetLinks([
        { packageName: 'com.wapsell.app', fingerprints: [FINGERPRINT] },
        { packageName: 'com.wapsell.negocios', fingerprints: [] },
      ]),
    ).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.wapsell.app',
          sha256_cert_fingerprints: [FINGERPRINT],
        },
      },
    ]);
  });

  it('answers JSON, with well written fingerprints only', async () => {
    const response = at('https://app.wapsell.com/.well-known/assetlinks.json');
    expect(response.headers.get('content-type')).toContain('application/json');
    const links = (await response.json()) as ReturnType<typeof androidAssetLinks>;
    expect(links.map((link) => link.target.package_name)).toEqual([
      'com.wapsell.app',
      'com.wapsell.negocios',
    ]);
    for (const { target } of links) {
      for (const fingerprint of target.sha256_cert_fingerprints) {
        expect(fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
      }
    }
  });

  // Play signs what it installs with its own key: each app must name it (or Android opens the
  // app's notifications and links outside it).
  it('names the key Play signs each app with, and the upload key', async () => {
    const links = (await at('https://app.wapsell.com/.well-known/assetlinks.json').json()) as ReturnType<typeof androidAssetLinks>;
    const keysOf = (name: string) =>
      links.find((link) => link.target.package_name === name)?.target.sha256_cert_fingerprints ?? [];
    expect(keysOf('com.wapsell.app')).toContain(
      'C0:3C:C2:03:16:D0:35:6E:86:81:BF:E7:74:AF:FA:DA:77:F3:60:78:D1:4E:5C:61:09:42:49:31:7D:37:90:A2',
    );
    expect(keysOf('com.wapsell.negocios')).toContain(
      'F2:D9:E5:C2:6F:BA:12:87:05:2B:D2:8D:C0:65:D4:BA:0B:7C:7A:22:57:D5:DD:3F:49:AC:AB:BD:10:E2:EC:68',
    );
    // What the phones actually carry: Play's deployment certificate for Negocios.
    expect(keysOf('com.wapsell.negocios')).toContain(
      'FF:0D:1D:57:67:56:4F:9E:77:26:52:63:B3:BE:81:C0:B8:EA:9C:56:52:71:2A:2A:9E:78:89:CE:AC:71:01:CA',
    );
    for (const name of ['com.wapsell.app', 'com.wapsell.negocios']) {
      expect(keysOf(name)).toContain(
        'B2:2A:3A:9D:5F:45:B0:11:25:38:54:7C:E0:70:BF:E5:04:0E:B0:5E:05:E5:46:9A:96:F6:48:B5:F9:C5:C2:D7',
      );
    }
  });

  // SSD-IAM-003: once each app has its own site, each site names only its own app.
  describe('with Wapsell Negocios on its own site', () => {
    afterEach(() => {
      delete process.env.BUSINESS_SITE_URL;
    });
    const apps = async (url: string) =>
      ((await at(url).json()) as ReturnType<typeof androidAssetLinks>).map((link) => link.target.package_name);

    it('names only the customers app on the customers site, and only Negocios on its site', async () => {
      process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
      expect(await apps('https://app.wapsell.com/.well-known/assetlinks.json')).toEqual(['com.wapsell.app']);
      expect(await apps('https://negocios.wapsell.com/.well-known/assetlinks.json')).toEqual(['com.wapsell.negocios']);
    });

    it('names both while there is a single site', async () => {
      expect(await apps('https://app.wapsell.com/.well-known/assetlinks.json')).toEqual(['com.wapsell.app', 'com.wapsell.negocios']);
    });
  });
});
