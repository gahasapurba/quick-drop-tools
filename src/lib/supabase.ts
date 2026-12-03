import { createClient } from '@supabase/supabase-js';
import * as tus from 'tus-js-client';
import type { Database } from '../types/database';
import { BUCKET, FEED_LIMIT, SIGNED_URL_TTL, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { buildUploadPath, isImageFile, storagePathOf } from './dropUtils';
import { deviceLabel } from './presentation';

export type Drop = Database['public']['Tables']['drops']['Row'];
export type DropType = 'text' | 'image' | 'file';
export type DropFilter = 'all' | DropType;
export interface FeedParams {
  type: DropFilter;
  /** Kata kunci pencarian (isi teks & nama berkas); kosong = riwayat biasa. */
  q: string;
}
export type DropPatch = Partial<Pick<Drop, 'content' | 'file_name' | 'pinned'>>;

/** Perangkat ini, mis. "iPhone · Safari" (disimpan di setiap drop yang dikirim). */
const DEVICE = typeof navigator === 'undefined' ? null : deviceLabel(navigator.userAgent, navigator.maxTouchPoints || 0);

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

// Kredensial lama dari menu ⚙️ (sebelum Fase 1) tidak dipakai lagi
try {
  localStorage.removeItem('qd_supabase_url');
  localStorage.removeItem('qd_supabase_key');
} catch {
  /* storage diblokir: tidak masalah */
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

// ---------- Auth ----------

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email atau password salah.' : error.message);
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  fail(error);
}

// ---------- Drops ----------

/**
 * Pola ilike untuk filter or=(...) PostgREST. Nilai diberi kutip ganda (koma, kurung, titik aman),
 * hanya " dan \ yang di-escape; * (wildcard PostgREST) dibuang. % dan _ tetap wildcard SQL —
 * hasil paling jauh sedikit lebih luas, tidak pernah ada yang terlewat.
 */
export function ilikePattern(q: string): string {
  const cleaned = q.replace(/\*/g, ' ').trim().replace(/[\\"]/g, (c) => `\\${c}`);
  return `"*${cleaned}*"`;
}

/**
 * Satu halaman riwayat (terbaru dulu), dengan kursor created_at. Tanpa pencarian, drop yang
 * di-pin tidak ikut (tampil di bagian "Disematkan"); dengan pencarian, semua drop dicari.
 */
export async function fetchDropsPage(params: FeedParams, before?: string): Promise<Drop[]> {
  let query = supabase.from('drops').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(FEED_LIMIT);
  const q = params.q.trim();
  if (q) {
    const p = ilikePattern(q);
    query = query.or(`content.ilike.${p},file_name.ilike.${p}`);
  } else {
    query = query.eq('pinned', false);
  }
  if (params.type !== 'all') query = query.eq('type', params.type);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  fail(error);
  return data ?? [];
}

export async function fetchPinnedDrops(): Promise<Drop[]> {
  const { data, error } = await supabase.from('drops').select('*').eq('pinned', true).order('created_at', { ascending: false });
  fail(error);
  return data ?? [];
}

export interface DropStats {
  /** Ukuran semua berkas milik pemilik (bukan hanya yang tampil). */
  sizes: number[];
  total: number;
}

export async function fetchDropStats(): Promise<DropStats> {
  const [files, count] = await Promise.all([
    supabase.from('drops').select('file_size').not('file_size', 'is', null),
    supabase.from('drops').select('id', { count: 'exact', head: true })
  ]);
  fail(files.error);
  fail(count.error);
  return { sizes: (files.data ?? []).map((r) => Number(r.file_size) || 0), total: count.count ?? 0 };
}

export async function insertTextDrop(content: string): Promise<Drop> {
  const { data, error } = await supabase.from('drops').insert({ type: 'text', content, device: DEVICE }).select().single();
  fail(error);
  return data!;
}

export type UploadProgress = (sent: number, total: number) => void;

/** Potongan unggahan resumable Supabase (wajib tepat 6 MB). */
const TUS_CHUNK = 6 * 1024 * 1024;

/**
 * Unggah ke Storage lewat protokol TUS (resumable): per potongan 6 MB, coba ulang otomatis saat
 * koneksi putus, dan melanjutkan unggahan yang terputus — juga setelah halaman dimuat ulang, bila
 * berkas yang sama dipilih lagi (dikenali dari nama, tipe, ukuran, waktu ubah; URL unggahan
 * disimpan tus di localStorage, berlaku 24 jam di Supabase). Mengembalikan path objek.
 */
function tusUpload(ownerId: string, file: File, onProgress?: UploadProgress): Promise<string> {
  return new Promise((resolve, reject) => {
    let objectName = buildUploadPath(ownerId, file.name);
    const upload = new tus.Upload(file, {
      endpoint: `${SUPABASE_URL}/storage/v1/upload/resumable`,
      chunkSize: TUS_CHUNK,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000, 30000],
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: { apikey: SUPABASE_ANON_KEY, 'x-upsert': 'false' },
      metadata: { bucketName: BUCKET, objectName, contentType: file.type || 'application/octet-stream', cacheControl: '3600' },
      // Token terbaru di setiap permintaan (unggahan panjang bisa melewati masa berlaku token)
      onBeforeRequest: async (req) => {
        const { data } = await supabase.auth.getSession();
        if (data.session) req.setHeader('authorization', `Bearer ${data.session.access_token}`);
      },
      onProgress: (sent, total) => onProgress?.(sent, total),
      onSuccess: () => resolve(objectName),
      onError: (err) => {
        const status = (err as tus.DetailedError).originalResponse?.getStatus?.();
        const body = (err as tus.DetailedError).originalResponse?.getBody?.() ?? '';
        // Berkas sudah terunggah penuh sebelumnya (tab tertutup sebelum barisnya tersimpan)
        if (status === 409 || /already exists|Duplicate/i.test(body)) return resolve(objectName);
        reject(new Error(status ? `unggah gagal (HTTP ${status})` : err.message));
      }
    });
    upload
      .findPreviousUploads()
      .then((previous) => {
        const prev = previous
          .filter((p) => p.metadata?.objectName?.startsWith(`${ownerId}/`))
          .sort((a, b) => (a.creationTime < b.creationTime ? 1 : -1))[0];
        if (prev) {
          objectName = prev.metadata.objectName;
          upload.options.metadata = { ...upload.options.metadata, objectName };
          upload.resumeFromPreviousUpload(prev);
        }
        upload.start();
      })
      .catch(() => upload.start());
  });
}

/** Unggah satu berkas lalu simpan metadatanya; bila simpan gagal, berkas di storage ikut dihapus. */
export async function uploadFileDrop(ownerId: string, file: File, onProgress?: UploadProgress): Promise<Drop> {
  const filePath = await tusUpload(ownerId, file, onProgress);

  const { data, error } = await supabase
    .from('drops')
    .insert({
      type: isImageFile(file) ? 'image' : 'file',
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      content: '',
      device: DEVICE
    })
    .select()
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([filePath]);
    throw new Error(error.message);
  }
  return data!;
}

/** Ubah drop (hanya content, file_name, pinned yang diizinkan database). */
export async function updateDrop(id: string, patch: DropPatch): Promise<Drop> {
  const { data, error } = await supabase.from('drops').update(patch).eq('id', id).select().single();
  fail(error);
  return data!;
}

/** Hapus tepat drop yang diberikan (baris + berkasnya), bukan "semua baris". */
export async function deleteDrops(drops: Drop[]): Promise<void> {
  if (drops.length === 0) return;
  const { error } = await supabase.from('drops').delete().in('id', drops.map((d) => d.id));
  fail(error);
  const paths = drops.map(storagePathOf).filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    const { error: removeErr } = await supabase.storage.from(BUCKET).remove(paths);
    if (removeErr) console.warn('Berkas storage tidak terhapus:', removeErr.message);
  }
}

// ---------- Storage (bucket privat) ----------

export async function createSignedUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL, download ? { download } : undefined);
  fail(error);
  if (!data?.signedUrl) throw new Error('Berkas tidak ditemukan');
  return data.signedUrl;
}

export async function downloadBlob(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  fail(error);
  if (!data) throw new Error('Berkas kosong');
  return data;
}

// ---------- Pengaturan ----------

export const DEFAULT_RETENTION_DAYS = 30;

/** Masa simpan drop yang tidak di-pin (hari); null = tidak pernah. Tanpa baris = 30 hari. */
export async function fetchRetentionDays(): Promise<number | null> {
  const { data, error } = await supabase.from('user_settings').select('retention_days').maybeSingle();
  fail(error);
  return data ? data.retention_days : DEFAULT_RETENTION_DAYS;
}

export async function saveRetentionDays(days: number | null): Promise<void> {
  const { error } = await supabase
    .from('user_settings')
    .upsert({ retention_days: days }, { onConflict: 'owner_id' });
  fail(error);
}
