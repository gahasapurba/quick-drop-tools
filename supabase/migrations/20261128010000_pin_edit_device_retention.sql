-- ==============================================================================
-- Fase 4 — pin, edit, label perangkat, masa simpan (kedaluwarsa otomatis)
--
-- * drops.pinned: drop yang di-pin tidak pernah kedaluwarsa. SEMUA drop yang sudah ada saat
--   migration ini berjalan di-pin, agar tidak ada data lama yang ikut terhapus otomatis.
-- * drops.device: perangkat pengirim (mis. "iPhone · Safari"), diisi klien saat kirim.
-- * Edit: pemilik boleh mengubah HANYA content, file_name, pinned (hak per kolom);
--   owner_id, file_path, file_size, type, created_at tidak bisa diubah. updated_at via trigger.
-- * user_settings.retention_days: 7 / 30 / 90 / NULL (= tidak pernah). Tanpa baris = 30 hari.
--   Penghapusan dijalankan scripts/purge-expired.cjs (GitHub Actions, service role).
-- Aditif: tidak ada baris yang dihapus.
-- ==============================================================================

-- 1. Kolom baru
ALTER TABLE public.drops
  ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS device TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;

-- Drop lama (sebelum fitur kedaluwarsa ada) dipertahankan selamanya
UPDATE public.drops SET pinned = true WHERE pinned = false;

ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_device_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_device_length CHECK (device IS NULL OR char_length(device) <= 80);
ALTER TABLE public.drops DROP CONSTRAINT IF EXISTS drops_file_name_length;
ALTER TABLE public.drops ADD CONSTRAINT drops_file_name_length CHECK (file_name IS NULL OR char_length(file_name) BETWEEN 1 AND 255);

CREATE INDEX IF NOT EXISTS drops_owner_pinned_created_idx ON public.drops (owner_id, pinned, created_at DESC);

-- 2. updated_at otomatis saat diedit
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

-- 3. Edit hanya oleh pemilik, hanya kolom tertentu
DROP POLICY IF EXISTS "Owner updates drops" ON public.drops;
CREATE POLICY "Owner updates drops" ON public.drops
  FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

REVOKE UPDATE ON public.drops FROM authenticated;
GRANT UPDATE (content, file_name, pinned) ON public.drops TO authenticated;

-- 4. Pengaturan per pengguna (masa simpan)
CREATE TABLE IF NOT EXISTS public.user_settings (
  owner_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE DEFAULT auth.uid(),
  retention_days INTEGER DEFAULT 30 CHECK (retention_days IS NULL OR retention_days IN (7, 30, 90)),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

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
GRANT UPDATE (retention_days, updated_at) ON public.user_settings TO authenticated;
