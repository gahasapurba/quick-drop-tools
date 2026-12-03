import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from './config';
import { buildUploadPath, canPreviewDrop, canPreviewFile, isImageFile, oversizedFiles, PREVIEW_MAX_BYTES, storagePathOf, storageUsage } from './dropUtils';

const OWNER = '64235fa1-03f1-408a-9596-f933405a9073';

describe('storagePathOf', () => {
  it('memakai file_path', () => {
    expect(storagePathOf({ file_path: `${OWNER}/a.png` })).toBe(`${OWNER}/a.png`);
  });
  it('tanpa berkas → null', () => {
    expect(storagePathOf({ file_path: null })).toBeNull();
    expect(storagePathOf({ file_path: '' })).toBeNull();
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

describe('pratinjau gambar (hemat memori)', () => {
  const MB = 1024 * 1024;
  it('foto biasa dipratinjau', () => {
    expect(canPreviewFile({ type: 'image/jpeg', size: 3 * MB })).toBe(true);
    expect(canPreviewFile({ type: 'image/heic', size: 4 * MB })).toBe(true);
    expect(canPreviewDrop({ file_name: 'IMG_1.PNG', file_size: 2 * MB })).toBe(true);
  });
  it('RAW/ProRAW tidak pernah dipratinjau', () => {
    expect(canPreviewFile({ type: 'image/x-adobe-dng', size: 2 * MB })).toBe(false);
    expect(canPreviewDrop({ file_name: 'IMG_6808.DNG', file_size: 47 * MB })).toBe(false);
    expect(canPreviewFile({ type: 'image/tiff', size: MB })).toBe(false);
  });
  it('gambar di atas batas ukuran tidak dipratinjau', () => {
    expect(canPreviewFile({ type: 'image/jpeg', size: PREVIEW_MAX_BYTES + 1 })).toBe(false);
    expect(canPreviewDrop({ file_name: 'besar.jpg', file_size: PREVIEW_MAX_BYTES + 1 })).toBe(false);
    expect(canPreviewDrop({ file_name: 'pas.jpg', file_size: PREVIEW_MAX_BYTES })).toBe(true);
  });
  it('tanpa nama/ukuran aman', () => {
    expect(canPreviewDrop({ file_name: null, file_size: null })).toBe(false);
  });
});
