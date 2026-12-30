import { describe, expect, it, vi } from 'vitest';
import { photoName, saveWithPhotos, shrunkSize } from './add-machine-photos.js';

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

/** ADR 0410 (Nimish, 30 Dec): Add machine takes an optional machine photo and nameplate photo, kept with the machine. */
describe('Photos on Add machine', () => {
  it('names each photo after the machine, so its documents say what it is', () => {
    expect(photoName('machine', ' VMC-01 ')).toBe('VMC-01 machine photo');
    expect(photoName('plate', 'VMC-01')).toBe('VMC-01 nameplate');
    expect(photoName('plate', 'A/B:7')).toBe('A-B-7 nameplate');
    expect(photoName('machine', '  ')).toBe('machine photo');
  });

  it('saves a machine with no photos without sending any', async () => {
    const create = vi.fn(async () => ({ id: 'm1' }));
    const upload = vi.fn(async () => undefined);
    const out = await saveWithPhotos(
      { create, upload },
      { savedId: null, code: 'L-4', photos: {} },
    );
    expect(out).toEqual({ id: 'm1', failed: [], reason: null });
    expect(create).toHaveBeenCalledTimes(1);
    expect(upload).not.toHaveBeenCalled();
  });

  it('adds the machine first, then the machine photo and the nameplate, under their names', async () => {
    const order: string[] = [];
    const create = vi.fn(async () => {
      order.push('create');
      return { id: 'm1' };
    });
    const upload = vi.fn(async (id: string, _file: File, name: string) => {
      order.push(`${id}:${name}`);
    });
    const photos = { machine: photo('IMG_1.jpg'), plate: photo('IMG_2.jpg') };
    const out = await saveWithPhotos({ create, upload }, { savedId: null, code: 'L-4', photos });
    expect(out.failed).toEqual([]);
    expect(order).toEqual(['create', 'm1:L-4 machine photo', 'm1:L-4 nameplate']);
  });

  it('keeps the machine when a photo fails, and says which photo is still to send', async () => {
    const upload = vi.fn(async (_id: string, _file: File, name: string) => {
      if (name.endsWith('nameplate')) throw new Error('too large');
    });
    const photos = { machine: photo('a.jpg'), plate: photo('b.jpg') };
    const out = await saveWithPhotos(
      { create: async () => ({ id: 'm1' }), upload },
      { savedId: null, code: 'L-4', photos },
    );
    expect(out).toEqual({ id: 'm1', failed: ['plate'], reason: 'too large' });
  });

  it('never adds the machine twice: a second try only sends the photos left', async () => {
    const create = vi.fn(async () => ({ id: 'other' }));
    const upload = vi.fn(async () => undefined);
    const out = await saveWithPhotos(
      { create, upload },
      { savedId: 'm1', code: 'L-4', photos: { plate: photo('b.jpg') } },
    );
    expect(create).not.toHaveBeenCalled();
    expect(upload).toHaveBeenCalledWith('m1', expect.any(File), 'L-4 nameplate');
    expect(out.id).toBe('m1');
  });

  it('shrinks a big phone photo to a 2,000 px long side and leaves a small one alone', () => {
    expect(shrunkSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(shrunkSize(3000, 4000)).toEqual({ width: 1500, height: 2000 });
    expect(shrunkSize(1200, 900)).toEqual({ width: 1200, height: 900 });
  });
});
