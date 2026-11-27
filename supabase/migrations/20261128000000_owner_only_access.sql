-- ==============================================================================
-- Fase 1 — QuickDrop hanya untuk pemilik yang login (Supabase Auth)
--
-- Sebelumnya: policy "Allow public all drops" / "Allow public all storage"
-- (FOR ALL untuk anon) — siapa pun yang tahu anon key bisa membaca, mengubah,
-- dan menghapus semua drop & berkas, dan bucket drop-files publik.
--
-- Sesudahnya:
--   * drops.owner_id (default auth.uid()); baris hanya terlihat/terhapus oleh pemiliknya.
--   * Tidak ada policy UPDATE: drop tidak bisa diubah setelah dikirim.
--   * Bucket drop-files privat (berkas dibuka lewat signed URL), batas 50 MB/berkas,
--     berkas wajib di folder <auth.uid()>/... milik pengguna itu.
--   * anon tidak punya akses apa pun.
-- Aditif terhadap data: tidak ada baris yang dihapus.
-- ==============================================================================

-- 1. Kolom pemilik + path storage (file_url publik lama tidak lagi bisa dibuka setelah bucket privat)
ALTER TABLE public.drops
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users (id) ON DELETE CASCADE DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS file_path TEXT;

-- Isi file_path dari file_url publik lama (".../object/public/drop-files/<path>")
UPDATE public.drops
SET file_path = split_part(file_url, '/drop-files/', 2)
WHERE file_path IS NULL AND file_url LIKE '%/drop-files/%';

-- Drop lama (sebelum login ada) menjadi milik akun pemilik — hanya bila tepat satu akun ada
UPDATE public.drops
SET owner_id = (SELECT id FROM auth.users LIMIT 1)
WHERE owner_id IS NULL AND (SELECT count(*) FROM auth.users) = 1;

CREATE INDEX IF NOT EXISTS drops_owner_created_idx ON public.drops (owner_id, created_at DESC);

-- Batas wajar agar satu drop tidak membengkakkan database
ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_content_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_content_length CHECK (content IS NULL OR char_length(content) <= 100000);

-- 2. RLS tabel drops
ALTER TABLE public.drops ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public read drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public insert drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public delete drops" ON public.drops;
DROP POLICY IF EXISTS "Owner reads drops" ON public.drops;
DROP POLICY IF EXISTS "Owner inserts drops" ON public.drops;
DROP POLICY IF EXISTS "Owner deletes drops" ON public.drops;

CREATE POLICY "Owner reads drops" ON public.drops
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner inserts drops" ON public.drops
  FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner deletes drops" ON public.drops
  FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));

REVOKE ALL ON public.drops FROM anon;
REVOKE UPDATE, TRUNCATE ON public.drops FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.drops TO authenticated;

-- 3. Storage: bucket privat, 50 MB per berkas (batas Supabase Free Tier)
UPDATE storage.buckets SET public = false, file_size_limit = 52428800 WHERE id = 'drop-files';

DROP POLICY IF EXISTS "Allow public all storage" ON storage.objects;
DROP POLICY IF EXISTS "Public Read drop-files" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload drop-files" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete drop-files" ON storage.objects;
DROP POLICY IF EXISTS "Owner reads drop-files" ON storage.objects;
DROP POLICY IF EXISTS "Owner uploads drop-files" ON storage.objects;
DROP POLICY IF EXISTS "Owner deletes drop-files" ON storage.objects;

CREATE POLICY "Owner reads drop-files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'drop-files' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "Owner uploads drop-files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'drop-files' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "Owner deletes drop-files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'drop-files' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
