// Project Supabase QuickDrop. Anon key memang publik (dikirim ke browser); keamanan data dijaga
// oleh RLS: hanya pemilik yang login yang bisa membaca, mengirim, dan menghapus drop.
// Nilai bawaan dipakai bila build tidak punya variabel VITE_* (mis. Netlify tanpa env).
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || 'https://icwuoqzwrflpuvmfcglx.supabase.co';
export const SUPABASE_ANON_KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imljd3VvcXp3cmZscHV2bWZjZ2x4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwODg3ODUsImV4cCI6MjEwODY2NDc4NX0.ZevyUa5jviGXy9ALzL9GHvP-1smppmKzauACfFW9feo';

export const BUCKET = 'drop-files';
/** Batas per berkas di bucket (Supabase Free Tier). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Kuota storage Supabase Free Tier. */
export const MAX_STORAGE_BYTES = 1024 * 1024 * 1024;
/** Masa berlaku signed URL, detik. */
export const SIGNED_URL_TTL = 60 * 60;
/** Jumlah drop terbaru yang dimuat di riwayat. */
export const FEED_LIMIT = 40;
/** Jeda sebelum hapus permanen (bisa dibatalkan). */
export const UNDO_MS = 5000;
/** Batas panjang teks (sama dengan constraint drops_content_length). */
export const MAX_TEXT_LENGTH = 100_000;
