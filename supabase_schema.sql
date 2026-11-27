-- ==============================================================================
-- QUICK DROP — MASTER SCHEMA SUPABASE (idempotent, aman dijalankan ulang untuk recovery)
-- Riwayat perubahan per langkah ada di supabase/migrations/.
--
-- Model akses (sejak Fase 1, 28 Nov 2026): hanya pemilik yang login (Supabase Auth)
-- yang bisa membaca, mengirim, dan menghapus drop serta berkasnya. anon tidak punya akses.
-- Pendaftaran akun publik dimatikan di Auth settings (akun dibuat lewat admin API).
-- ==============================================================================

-- 1. Tabel drops (teks, gambar, file)
CREATE TABLE IF NOT EXISTS public.drops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text', 'image', 'file')),
    content TEXT,      -- Teks atau caption
    file_url TEXT,     -- LAMA: URL publik (sebelum bucket privat); drop baru memakai file_path
    file_name TEXT,    -- Nama asli file
    file_size BIGINT   -- Ukuran file dalam bytes
);

ALTER TABLE public.drops
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users (id) ON DELETE CASCADE DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS file_path TEXT; -- path di bucket drop-files: <owner_id>/<nama>

CREATE INDEX IF NOT EXISTS drops_owner_created_idx ON public.drops (owner_id, created_at DESC);

ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_content_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_content_length CHECK (content IS NULL OR char_length(content) <= 100000);

-- 2. Row Level Security: hanya pemilik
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

-- 3. Realtime untuk tabel drops
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'drops') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.drops;
  END IF;
END $$;

-- 4. Storage: bucket privat drop-files (signed URL), 50 MB per berkas
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('drop-files', 'drop-files', false, 52428800)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 52428800;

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
