import { describe, expect, it } from 'vitest';
import { loader } from '../app/routes/[.]well-known.assetlinks[.]json';
import { androidAssetLinks } from '../app/utils/android-apps';

const FINGERPRINT = Array(32).fill('AB').join(':');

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
    const response = loader();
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
});
