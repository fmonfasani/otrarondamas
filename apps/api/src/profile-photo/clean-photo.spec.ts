import sharp from 'sharp';
import { PHOTO_MAX_BYTES } from '../catalog/product-photos';
import { cleanPhoto } from './clean-photo';

const canvas = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#cc3300' } });
const upload = (buffer: Buffer) => cleanPhoto({ buffer, size: buffer.length });

describe('SSD-CRE-001 D-CRE-08 — cleaning an uploaded photo', () => {
  it('takes out where it was taken and everything else the camera wrote', async () => {
    const taken = await canvas(300, 200)
      .withExif({
        IFD0: { Make: 'TelefonoDePrueba' },
        IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '32/1 57/1 0/1' },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(taken).metadata()).exif).toBeDefined();
    expect(taken.includes('TelefonoDePrueba')).toBe(true);

    const clean = await upload(taken);
    const meta = await sharp(clean).metadata();
    expect([meta.exif, meta.xmp, meta.iptc]).toEqual([undefined, undefined, undefined]);
    expect(clean.includes('TelefonoDePrueba')).toBe(false);
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 300, 200]);
  });

  it('leaves it upright and no longer than 2000 px', async () => {
    const sideways = await canvas(3000, 1500).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const meta = await sharp(await upload(sideways)).metadata();
    expect([meta.width, meta.height, meta.orientation]).toEqual([1000, 2000, undefined]);
  });

  it('refuses what is not a photo, is broken, missing or too heavy', async () => {
    await expect(cleanPhoto(undefined)).rejects.toThrow('Elegí una foto');
    await expect(upload(Buffer.from('<svg/>'))).rejects.toThrow('JPG, PNG o WebP');
    await expect(upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]))).rejects.toThrow(
      'No pudimos abrir',
    );
    const heavy = { buffer: Buffer.from([0xff, 0xd8, 0xff]), size: PHOTO_MAX_BYTES + 1 };
    await expect(cleanPhoto(heavy)).rejects.toThrow('5 MB');
  });
});
