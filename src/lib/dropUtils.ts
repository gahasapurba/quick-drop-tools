import { MAX_FILE_BYTES, MAX_STORAGE_BYTES } from './config';
import type { Drop } from './supabase';

/** Path berkas di bucket drop-files. Drop lama hanya punya file_url publik (sebelum bucket privat). */
export function storagePathOf(drop: Pick<Drop, 'file_path' | 'file_url'>): string | null {
  if (drop.file_path) return drop.file_path;
  if (drop.file_url && drop.file_url.includes('/drop-files/')) {
    const tail = drop.file_url.split('/drop-files/')[1];
    return tail ? decodeURIComponent(tail.split('?')[0]) : null;
  }
  return null;
}

/** Path unggahan baru: folder pertama wajib id pemilik (diperiksa policy storage). */
export function buildUploadPath(ownerId: string, fileName: string, now = Date.now(), random = Math.random()): string {
  const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const suffix = random.toString(36).substring(2, 8).padEnd(6, '0');
  return `${ownerId}/${now}_${suffix}.${ext || 'dat'}`;
}

export function isImageFile(file: Pick<File, 'type'>): boolean {
  return file.type.startsWith('image/');
}

/** Berkas yang melebihi batas bucket (ditolak sebelum diunggah). */
export function oversizedFiles<T extends Pick<File, 'size'>>(files: T[], limit = MAX_FILE_BYTES): T[] {
  return files.filter((f) => f.size > limit);
}

export type StorageLevel = 'normal' | 'warning' | 'critical';

export interface StorageUsage {
  bytes: number;
  percent: number;
  level: StorageLevel;
}

export function storageUsage(sizes: Array<number | null | undefined>, max = MAX_STORAGE_BYTES): StorageUsage {
  const bytes = sizes.reduce<number>((sum, s) => sum + (Number(s) || 0), 0);
  const percent = Math.min(100, (bytes / max) * 100);
  const level: StorageLevel = percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'normal';
  return { bytes, percent, level };
}
