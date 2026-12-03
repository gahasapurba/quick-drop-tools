import { MAX_FILE_BYTES, MAX_STORAGE_BYTES } from './config';
import type { Drop } from './supabase';

/** Path berkas di bucket drop-files (null untuk drop teks). */
export function storagePathOf(drop: Pick<Drop, 'file_path'>): string | null {
  return drop.file_path || null;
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

/**
 * Pratinjau gambar hanya untuk format ringan & berukuran wajar. Foto RAW (DNG/ProRAW) atau gambar
 * sangat besar di-decode penuh oleh browser walau ditampilkan kecil (foto 48 MP ≈ 190 MB memori);
 * di iPhone beberapa sekaligus membuat Safari menutup & memuat ulang tab.
 */
export const PREVIEW_MAX_BYTES = 12 * 1024 * 1024;
const PREVIEW_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];
const PREVIEW_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif'];

export function canPreviewFile(file: Pick<File, 'type' | 'size'>): boolean {
  return PREVIEW_MIME.includes(file.type.toLowerCase()) && file.size <= PREVIEW_MAX_BYTES;
}

export function canPreviewDrop(drop: Pick<Drop, 'file_name' | 'file_size'>): boolean {
  const ext = (drop.file_name ?? '').split('.').pop()?.toLowerCase() ?? '';
  return PREVIEW_EXT.includes(ext) && (Number(drop.file_size) || 0) <= PREVIEW_MAX_BYTES;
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
