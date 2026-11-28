import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';
import { BUCKET, FEED_LIMIT, SIGNED_URL_TTL, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { buildUploadPath, isImageFile, storagePathOf } from './dropUtils';

export type Drop = Database['public']['Tables']['drops']['Row'];
export type DropType = 'text' | 'image' | 'file';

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

export async function fetchDrops(): Promise<Drop[]> {
  const { data, error } = await supabase
    .from('drops')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(FEED_LIMIT);
  fail(error);
  return data ?? [];
}

/** Ukuran semua berkas milik pemilik (bukan hanya yang tampil di riwayat). */
export async function fetchFileSizes(): Promise<number[]> {
  const { data, error } = await supabase.from('drops').select('file_size').not('file_size', 'is', null);
  fail(error);
  return (data ?? []).map((r) => Number(r.file_size) || 0);
}

export async function insertTextDrop(content: string): Promise<Drop> {
  const { data, error } = await supabase.from('drops').insert({ type: 'text', content }).select().single();
  fail(error);
  return data!;
}

/** Unggah satu berkas lalu simpan metadatanya; bila simpan gagal, berkas di storage ikut dihapus. */
export async function uploadFileDrop(ownerId: string, file: File): Promise<Drop> {
  const filePath = buildUploadPath(ownerId, file.name);
  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(filePath, file, {
    cacheControl: '3600',
    contentType: file.type || 'application/octet-stream',
    upsert: false
  });
  fail(uploadErr);

  const { data, error } = await supabase
    .from('drops')
    .insert({
      type: isImageFile(file) ? 'image' : 'file',
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      content: ''
    })
    .select()
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([filePath]);
    throw new Error(error.message);
  }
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
