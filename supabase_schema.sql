-- ==============================================================================
-- QUICK DROP — MASTER SCHEMA SUPABASE (idempotent, aman dijalankan ulang untuk recovery)
-- Riwayat perubahan per langkah ada di supabase/migrations/.
--
-- Fase 4 (28 Nov 2026): pin, edit (kolom terbatas), label perangkat, masa simpan per pengguna.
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
    file_name TEXT,    -- Nama asli file
    file_size BIGINT   -- Ukuran file dalam bytes
);

ALTER TABLE public.drops
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users (id) ON DELETE CASCADE DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS file_path TEXT, -- path di bucket drop-files: <owner_id>/<nama>
  ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT false, -- di-pin = tidak pernah kedaluwarsa
  ADD COLUMN IF NOT EXISTS device TEXT, -- perangkat pengirim, mis. "iPhone · Safari"
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE; -- diisi trigger saat diedit

-- Kolom lama yang sudah tidak dipakai (dihapus 1 Des 2026)
ALTER TABLE public.drops DROP COLUMN IF EXISTS file_url;

CREATE INDEX IF NOT EXISTS drops_owner_created_idx ON public.drops (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS drops_owner_pinned_created_idx ON public.drops (owner_id, pinned, created_at DESC);

ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_content_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_content_length CHECK (content IS NULL OR char_length(content) <= 100000);
ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_device_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_device_length CHECK (device IS NULL OR char_length(device) <= 80);
ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_file_name_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_file_name_length CHECK (file_name IS NULL OR char_length(file_name) BETWEEN 1 AND 255);

CREATE OR REPLACE FUNCTION public.drops_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS drops_touch_updated_at ON public.drops;
CREATE TRIGGER drops_touch_updated_at
  BEFORE UPDATE ON public.drops
  FOR EACH ROW EXECUTE FUNCTION public.drops_touch_updated_at();

-- 2. Row Level Security: hanya pemilik
ALTER TABLE public.drops ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public read drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public insert drops" ON public.drops;
DROP POLICY IF EXISTS "Allow public delete drops" ON public.drops;
DROP POLICY IF EXISTS "Owner reads drops" ON public.drops;
DROP POLICY IF EXISTS "Owner inserts drops" ON public.drops;
DROP POLICY IF EXISTS "Owner deletes drops" ON public.drops;
DROP POLICY IF EXISTS "Owner updates drops" ON public.drops;

CREATE POLICY "Owner reads drops" ON public.drops
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner inserts drops" ON public.drops
  FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner deletes drops" ON public.drops
  FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));
-- Edit: hanya pemilik, hanya content / file_name / pinned (hak per kolom di bawah)
CREATE POLICY "Owner updates drops" ON public.drops
  FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

REVOKE ALL ON public.drops FROM anon;
REVOKE UPDATE, TRUNCATE ON public.drops FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.drops TO authenticated;
GRANT UPDATE (content, file_name, pinned) ON public.drops TO authenticated;

-- 2b. Pengaturan per pengguna: masa simpan drop yang tidak di-pin (7/30/90 hari, NULL = tidak pernah;
-- tanpa baris = 30 hari). Penghapusan: scripts/purge-expired.cjs (GitHub Actions, setelah backup).
CREATE TABLE IF NOT EXISTS public.user_settings (
  owner_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE DEFAULT auth.uid(),
  retention_days INTEGER DEFAULT 30 CHECK (retention_days IS NULL OR retention_days IN (7, 30, 90))
);
ALTER TABLE public.user_settings DROP COLUMN IF EXISTS updated_at; -- tidak pernah dibaca (dihapus 1 Des 2026)

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner reads settings" ON public.user_settings;
DROP POLICY IF EXISTS "Owner inserts settings" ON public.user_settings;
DROP POLICY IF EXISTS "Owner updates settings" ON public.user_settings;
CREATE POLICY "Owner reads settings" ON public.user_settings
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner inserts settings" ON public.user_settings
  FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner updates settings" ON public.user_settings
  FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));

REVOKE ALL ON public.user_settings FROM anon;
REVOKE ALL ON public.user_settings FROM authenticated;
GRANT SELECT, INSERT ON public.user_settings TO authenticated;
GRANT UPDATE (retention_days) ON public.user_settings TO authenticated;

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
