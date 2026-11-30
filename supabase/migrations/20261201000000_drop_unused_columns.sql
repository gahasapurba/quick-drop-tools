-- ==============================================================================
-- Hapus kolom yang tidak terpakai (audit kolom 1 Des 2026)
--
-- * drops.file_url — sisa URL publik dari sebelum Fase 1 (bucket kini privat; drop baru menyimpan
--   file_path). 0 baris memakainya saat migration ini dibuat.
-- * user_settings.updated_at — diisi saat menyimpan masa simpan tetapi tidak pernah dibaca.
--
-- Klien yang tayang sudah tidak memakai keduanya (commit 5ea2c38). scripts/restore-db.cjs membuang/
-- memetakan kolom ini sehingga backup lama tetap bisa dipulihkan.
-- ==============================================================================

ALTER TABLE public.drops DROP COLUMN IF EXISTS file_url;
ALTER TABLE public.user_settings DROP COLUMN IF EXISTS updated_at;

-- Hak ubah per kolom user_settings: kini hanya retention_days
REVOKE UPDATE ON public.user_settings FROM authenticated;
GRANT UPDATE (retention_days) ON public.user_settings TO authenticated;
