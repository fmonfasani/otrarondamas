import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import {
  type PhotoRow,
  type PhotoRowStore,
  ProfilePhotoService,
  photoVersion,
} from './profile-photo.service';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const download = jest.fn<Promise<Buffer>, [string]>();

function rows(initial: PhotoRow): PhotoRowStore & { state: PhotoRow } {
  const store = {
    state: { ...initial },
    owner: { kind: 'user' as const, id: 'u1' },
    read: async () => ({ ...store.state }),
    save: async (data: Partial<PhotoRow>) => {
      store.state = { ...store.state, ...data };
    },
  };
  return store;
}

describe('profile photos from Google', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'perfil-spec-'));
  const service = new ProfilePhotoService();
  (service as unknown as { download: typeof download }).download = download;
  beforeAll(() => {
    process.env.CATALOG_STORAGE_DIR = dir;
  });
  afterAll(() => {
    delete process.env.CATALOG_STORAGE_DIR;
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(() => download.mockReset());

  it('copies the Google photo once, and again only when the link changes', async () => {
    download.mockResolvedValue(JPG);
    const person = rows({ fotoKey: null, fotoPropia: false, fotoOrigenUrl: null });
    await service.syncFromGoogle(person, 'https://lh3.googleusercontent.com/a');
    expect(person.state.fotoKey).toMatch(/^perfiles\/user\/u1\/.+\.jpg$/);
    expect(person.state.fotoOrigenUrl).toBe('https://lh3.googleusercontent.com/a');
    await service.syncFromGoogle(person, 'https://lh3.googleusercontent.com/a');
    expect(download).toHaveBeenCalledTimes(1);
    const first = person.state.fotoKey;
    await service.syncFromGoogle(person, 'https://lh3.googleusercontent.com/b');
    expect(person.state.fotoKey).not.toBe(first);
  });

  it('never replaces a photo the person chose, nor a removed one', async () => {
    download.mockResolvedValue(JPG);
    const chose = rows({
      fotoKey: 'perfiles/user/u1/x.jpg',
      fotoPropia: true,
      fotoOrigenUrl: null,
    });
    await service.syncFromGoogle(chose, 'https://lh3.googleusercontent.com/a');
    const removed = rows({ fotoKey: null, fotoPropia: true, fotoOrigenUrl: null });
    await service.syncFromGoogle(removed, 'https://lh3.googleusercontent.com/a');
    expect(download).not.toHaveBeenCalled();
    expect(removed.state.fotoKey).toBeNull();
  });

  it('a failed download or a non-photo never fails the sign-in', async () => {
    download.mockRejectedValue(new Error('el sitio tardó demasiado.'));
    const person = rows({ fotoKey: null, fotoPropia: false, fotoOrigenUrl: null });
    await expect(service.syncFromGoogle(person, 'https://x.test/a')).resolves.toBeUndefined();
    download.mockResolvedValue(Buffer.from('<html>'));
    await expect(service.syncFromGoogle(person, 'https://x.test/a')).resolves.toBeUndefined();
    expect(person.state.fotoKey).toBeNull();
  });

  it('a Facebook photo only fills a gap', async () => {
    download.mockResolvedValue(JPG);
    const empty = rows({ fotoKey: null, fotoPropia: false, fotoOrigenUrl: null });
    await service.fillFromFacebook(empty, 'https://lookaside.test/1');
    const copied = empty.state.fotoKey;
    expect(copied).toMatch(/^perfiles\/user\/u1\/.+\.jpg$/);
    // The next sign-in brings another link for the same photo: nothing to do.
    await service.fillFromFacebook(empty, 'https://lookaside.test/2');
    const removed = rows({ fotoKey: null, fotoPropia: true, fotoOrigenUrl: null });
    await service.fillFromFacebook(removed, 'https://lookaside.test/1');
    expect(download).toHaveBeenCalledTimes(1);
    expect(empty.state.fotoKey).toBe(copied);
    expect(removed.state.fotoKey).toBeNull();
  });

  it('a connected Instagram always shows its photo of now', async () => {
    download.mockResolvedValue(JPG);
    const card = rows({ fotoKey: null, fotoPropia: false, fotoOrigenUrl: null });
    await service.replaceFromInstagram(card, 'https://cdn.test/1');
    const first = card.state.fotoKey;
    await service.replaceFromInstagram(card, 'https://cdn.test/1');
    expect(card.state.fotoKey).toMatch(/^perfiles\/user\/u1\/.+\.jpg$/);
    expect(card.state.fotoKey).not.toBe(first);
  });

  it('names a photo version from its file', () => {
    expect(photoVersion('perfiles/user/u1/0123456789abcdef.jpg')).toBe('0123456789ab');
    expect(photoVersion(null)).toBeNull();
  });
});
