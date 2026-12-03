import { describe, expect, it } from 'vitest';
import { pendingKey, readPending, toPending, withoutPending, writePending } from './pendingUploads';

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('antrean unggahan terputus', () => {
  const a = { name: 'IMG_6808.DNG', size: 47_000_000, lastModified: 1 };
  const b = { name: 'IMG_6809.DNG', size: 41_000_000, lastModified: 2 };
  it('simpan & baca kembali; kosong menghapus kunci', () => {
    const s = memoryStorage();
    writePending([a, b], s);
    expect(readPending(s)).toEqual([a, b]);
    writePending([], s);
    expect(s.m.size).toBe(0);
    expect(readPending(s)).toEqual([]);
  });
  it('isi rusak / storage tidak ada → kosong, tanpa error', () => {
    expect(readPending({ getItem: () => '{rusak' })).toEqual([]);
    expect(readPending({ getItem: () => '"bukan list"' })).toEqual([]);
    expect(readPending(undefined)).toEqual([]);
  });
  it('identitas berkas: nama + ukuran + waktu ubah', () => {
    expect(pendingKey(a)).not.toBe(pendingKey({ ...a, lastModified: 9 }));
    expect(toPending({ name: 'x', size: 1, lastModified: 3 })).toEqual({ name: 'x', size: 1, lastModified: 3 });
    expect(withoutPending([a, b], a)).toEqual([b]);
  });
});
