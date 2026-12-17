import {
  httpsHost,
  isAllowedNetworkUrl,
  isAllowedPortfolioUrl,
  missingToPublish,
} from './creator-rules';

describe('SSD-CRE-001 creator rules', () => {
  it('accepts only plain https hosts', () => {
    expect(httpsHost('https://www.instagram.com/juana')).toBe('www.instagram.com');
    expect(httpsHost('instagram.com/juana')).toBeNull();
    expect(httpsHost('https://juana@instagram.com')).toBeNull();
    expect(httpsHost('https://instagram.com:8443/x')).toBeNull();
    expect(httpsHost('https://localhost/x')).toBeNull();
  });

  it('BR-CRE-006: each network takes only its own domains', () => {
    expect(isAllowedNetworkUrl('INSTAGRAM', 'https://instagram.com/juana')).toBe(true);
    expect(isAllowedNetworkUrl('INSTAGRAM', 'https://www.instagram.com/juana')).toBe(true);
    expect(isAllowedNetworkUrl('INSTAGRAM', 'https://tiktok.com/@juana')).toBe(false);
    expect(isAllowedNetworkUrl('INSTAGRAM', 'https://instagram.com.evil.io/juana')).toBe(false);
    expect(isAllowedNetworkUrl('INSTAGRAM', 'https://notinstagram.com/juana')).toBe(false);
    expect(isAllowedNetworkUrl('YOUTUBE', 'https://youtu.be/abc')).toBe(true);
    expect(isAllowedNetworkUrl('X', 'https://twitter.com/juana')).toBe(true);
    expect(isAllowedNetworkUrl('OTRA', 'https://twitch.tv/juana')).toBe(true);
    expect(isAllowedNetworkUrl('OTRA', 'https://mi-blog.com.ar')).toBe(false);
  });

  it('D-CRE-06: shorteners are never accepted', () => {
    expect(isAllowedNetworkUrl('OTRA', 'https://linktr.ee/juana')).toBe(false);
    expect(isAllowedPortfolioUrl('https://bit.ly/abc')).toBe(false);
    expect(isAllowedPortfolioUrl('https://mi-blog.com.ar/campania')).toBe(true);
  });

  it('BR-CRE-002: lists what is missing to publish', () => {
    expect(missingToPublish({ titular: ' ', rubros: 0, redes: 0, serviciosActivos: 0 })).toEqual([
      'TITULAR',
      'RUBRO',
      'RED',
      'SERVICIO',
    ]);
    expect(
      missingToPublish({ titular: 'Cocina', rubros: 1, redes: 1, serviciosActivos: 1 }),
    ).toEqual([]);
  });
});
