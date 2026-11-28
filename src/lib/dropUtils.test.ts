import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from './config';
import { buildUploadPath, isImageFile, oversizedFiles, storagePathOf, storageUsage } from './dropUtils';

const OWNER = '64235fa1-03f1-408a-9596-f933405a9073';

describe('storagePathOf', () => {
  it('mengutamakan file_path', () => {
    expect(storagePathOf({ file_path: `${OWNER}/a.png`, file_url: 'https://x/object/public/drop-files/old.png' })).toBe(`${OWNER}/a.png`);
  });
  it('membaca path dari file_url publik lama (decode + tanpa query)', () => {
    expect(storagePathOf({ file_path: null, file_url: 'https://p.supabase.co/storage/v1/object/public/drop-files/uploads/a%20b.png?t=1' })).toBe('uploads/a b.png');
  });
  it('tanpa berkas → null', () => {
    expect(storagePathOf({ file_path: null, file_url: null })).toBeNull();
    expect(storagePathOf({ file_path: null, file_url: 'https://elsewhere/x.png' })).toBeNull();
  });
});

describe('buildUploadPath', () => {
  it('folder pertama = id pemilik, ekstensi aman', () => {
    expect(buildUploadPath(OWNER, 'Foto Liburan.JPG', 1700000000000, 0.123456)).toMatch(new RegExp(`^${OWNER}/1700000000000_[a-z0-9]{6}\\.jpg$`));
  });
  it('tanpa ekstensi → .dat; karakter aneh dibuang', () => {
    expect(buildUploadPath(OWNER, 'README', 1, 0.5)).toMatch(/\.dat$/);
    expect(buildUploadPath(OWNER, 'a.p/n?g', 1, 0.5)).toMatch(/_[a-z0-9]{6}\.png$/);
    expect(buildUploadPath(OWNER, '../../x.ex e', 1, 0.5).startsWith(`${OWNER}/`)).toBe(true);
    expect(buildUploadPath(OWNER, '../../x.ex e', 1, 0.5)).not.toContain('..');
  });
});

describe('isImageFile & oversizedFiles', () => {
  it('mengenali gambar dari MIME', () => {
    expect(isImageFile({ type: 'image/heic' })).toBe(true);
    expect(isImageFile({ type: 'application/pdf' })).toBe(false);
  });
  it('menolak berkas > 50 MB saja', () => {
    const files = [{ size: MAX_FILE_BYTES }, { size: MAX_FILE_BYTES + 1 }, { size: 10 }];
    expect(oversizedFiles(files)).toEqual([{ size: MAX_FILE_BYTES + 1 }]);
  });
});

describe('storageUsage', () => {
  const GB = 1024 ** 3;
  it('menjumlah ukuran & mengabaikan null', () => {
    expect(storageUsage([1024, null, undefined, 1024]).bytes).toBe(2048);
  });
  it.each([
    [0.5 * GB, 'normal'],
    [0.8 * GB, 'warning'],
    [0.949 * GB, 'warning'],
    [0.95 * GB, 'critical'],
    [2 * GB, 'critical']
  ])('%s bytes → %s', (bytes, level) => {
    expect(storageUsage([bytes]).level).toBe(level);
  });
  it('persen maksimal 100', () => expect(storageUsage([3 * GB]).percent).toBe(100));
});
