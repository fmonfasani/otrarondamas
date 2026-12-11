import {
  type Exchange,
  type LinkDeps,
  LinkError,
  checkLink,
  downloadLink,
  isPublicAddress,
} from './photo-url';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PUBLIC = { address: '93.184.216.34', family: 4 };

/** A fake Internet: names to addresses, and URLs to answers. Records every address contacted. */
function fake(
  names: Record<string, string[]>,
  answers: Record<string, { status: number; location?: string; body?: Buffer }>,
) {
  const contacted: string[] = [];
  const exchange: Exchange = async (url, address) => {
    contacted.push(`${url.toString()} @ ${address.address}`);
    const answer = answers[url.toString()];
    if (!answer) return { status: 404, location: null, body: Buffer.alloc(0) };
    return { status: answer.status, location: answer.location ?? null, body: answer.body ?? JPG };
  };
  const deps: LinkDeps = {
    resolve: async (host) => {
      const list = names[host];
      if (!list) throw new Error('ENOTFOUND');
      return list.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
    },
    exchange,
  };
  return { deps, contacted };
}

describe('photos from links (bulk load, stage 3)', () => {
  it('tells public addresses from private, local, metadata and reserved ones', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      'no-ip',
    ]) {
      expect([address, isPublicAddress(address)]).toEqual([address, false]);
    }
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('accepts only https links on the usual port, with no user or password', () => {
    const plain = ['http', '//cdn.test/a.jpg'].join(':');
    for (const [link, reason] of [
      [plain, 'https'],
      ['ftp://cdn.test/a.jpg', 'https'],
      ['https://user:clave@cdn.test/a.jpg', 'usuario'],
      ['https://cdn.test:8443/a.jpg', 'puerto'],
      ['https://127.0.0.1/a.jpg', 'interna'],
      ['https://[::1]/a.jpg', 'interna'],
      ['https://localhost/a.jpg', 'interna'],
      ['https://metadata.google.internal/a.jpg', 'interna'],
      ['no es un link', 'válido'],
    ]) {
      expect(() => checkLink(link)).toThrow(reason);
    }
    expect(checkLink('https://cdn.test:443/a.jpg').hostname).toBe('cdn.test');
  });

  it('downloads a photo, connecting to the address it checked', async () => {
    const { deps, contacted } = fake(
      { 'cdn.test': [PUBLIC.address] },
      { 'https://cdn.test/a.jpg': { status: 200 } },
    );
    await expect(downloadLink('https://cdn.test/a.jpg', deps)).resolves.toEqual(JPG);
    expect(contacted).toEqual(['https://cdn.test/a.jpg @ 93.184.216.34']);
  });

  it('refuses a name that resolves to any internal address, without connecting', async () => {
    const { deps, contacted } = fake(
      { 'rebind.test': [PUBLIC.address, '10.0.0.5'] },
      { 'https://rebind.test/a.jpg': { status: 200 } },
    );
    await expect(downloadLink('https://rebind.test/a.jpg', deps)).rejects.toThrow('interna');
    expect(contacted).toEqual([]);
  });

  it('checks every redirect again, and stops after three', async () => {
    const inside = fake(
      { 'cdn.test': [PUBLIC.address], 'evil.test': ['169.254.169.254'] },
      {
        'https://cdn.test/a.jpg': { status: 302, location: 'https://evil.test/latest/meta-data' },
      },
    );
    await expect(downloadLink('https://cdn.test/a.jpg', inside.deps)).rejects.toThrow('interna');
    expect(inside.contacted).toHaveLength(1);

    const plain = fake(
      { 'cdn.test': [PUBLIC.address] },
      {
        'https://cdn.test/a.jpg': { status: 301, location: ['http', '//cdn.test/a.jpg'].join(':') },
      },
    );
    await expect(downloadLink('https://cdn.test/a.jpg', plain.deps)).rejects.toThrow('https');

    const loop = fake(
      { 'cdn.test': [PUBLIC.address] },
      {
        'https://cdn.test/1': { status: 302, location: '/2' },
        'https://cdn.test/2': { status: 302, location: '/3' },
        'https://cdn.test/3': { status: 302, location: '/4' },
        'https://cdn.test/4': { status: 302, location: '/5' },
      },
    );
    await expect(downloadLink('https://cdn.test/1', loop.deps)).rejects.toThrow('demasiadas');

    const ok = fake(
      { 'cdn.test': [PUBLIC.address], 'img.test': [PUBLIC.address] },
      {
        'https://cdn.test/a.jpg': { status: 302, location: 'https://img.test/a.jpg' },
        'https://img.test/a.jpg': { status: 200 },
      },
    );
    await expect(downloadLink('https://cdn.test/a.jpg', ok.deps)).resolves.toEqual(JPG);
  });

  it('reports an unknown site and an error answer', async () => {
    const { deps } = fake({ 'cdn.test': [PUBLIC.address] }, {});
    await expect(downloadLink('https://nada.test/a.jpg', deps)).rejects.toThrow(LinkError);
    await expect(downloadLink('https://cdn.test/a.jpg', deps)).rejects.toThrow('404');
  });
});
