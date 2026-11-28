# Catatan Serah-Terima Pengembangan — QuickDrop

Dokumen ini merangkum status perombakan QuickDrop agar pekerjaan bisa dilanjutkan dari perangkat lain (atau sesi AI baru) tanpa kehilangan konteks. **Tidak berisi rahasia**; kredensial disimpan di `.env` lokal (tidak ikut Git).

Terakhir diperbarui: 28 November 2026 (Fase 0, 1 & 2 selesai).

---

## 1. Cara melanjutkan di perangkat lain

1. `git pull origin main`.
2. Pastikan `.env` ada di root repo dengan: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_MGMT_TOKEN` (token akun Supabase yang sama dengan Bapekkris), `BACKUP_PASSPHRASE`, `QD_OWNER_EMAIL`, `QD_OWNER_PASSWORD`.
3. `npm install`, lalu `npm run build` (typecheck + build) dan `npm test` (unit).
4. Jalankan lokal: `npm run dev` (http://localhost:5173) atau `npm start` / `./start.sh` (sajikan `dist/` di http://localhost:3333; hanya berkas di `dist/`).
5. Uji e2e (sekali `npx playwright install chromium`): dengan server di :3333, `npm run test:e2e` (tambahkan `CHECK_RLS=1` untuk uji akses anon, `BASE_URL=https://quick-drop-gahasa.netlify.app` untuk produksi, `HEADED=1` untuk melihat browser).
6. Untuk AI (Claude Code): baca dokumen ini, lalu lanjutkan dari bagian **7. Langkah berikutnya**.

---

## 2. Tentang project

- Clipboard lintas perangkat pribadi (teks, gambar, file) — pengganti AirDrop/WhatsApp Web di laptop kantor. Juga dipakai sebagai jalur serah-terima catatan & kredensial antar laptop.
- Produksi: https://quick-drop-gahasa.netlify.app (Netlify, auto-deploy dari `main`, build `npm run build`, publish `dist/`).
- Supabase project `icwuoqzwrflpuvmfcglx` (akun Supabase yang sama dengan Bapekkris; CNT di akun lain). Tabel `drops`, bucket `drop-files`.
- Repo publik `gahasapurba/quick-drop-tools`.
- Stack: Vite 6 + React 19 + TypeScript 7 (strict) + TanStack Query 5 + Tailwind v4 (tanpa preflight) + Vitest + Playwright — versi dipin sama dengan cnt-it-apd-web.

## 3. Keputusan yang sudah disepakati (28 Nov 2026)

| Topik | Keputusan |
|---|---|
| Alur | Sama seperti bapekkris-web & cnt-it-apd-web: Fase 0 darurat → 1 keamanan → 2 arsitektur → 3 redesign → 4 fitur → 5 uji Master Checklist → 6 rilis |
| Akses | Login **Supabase Auth** (satu akun pemilik), RLS hanya pemilik, bucket privat + signed URL |
| Repo | Tetap **publik**; backup artifact dienkripsi |
| Stack target (Fase 2) | Vite + React + TypeScript + TanStack Query + Tailwind v4 + Vitest (sama dengan dua project lain) |
| Akses DB | SQL lewat Management API diizinkan; perubahan RLS/skema produksi tetap minta OK dulu |
| Data | Drop "PASSPHRASE BACKUP TERENKRIPSI" bersifat permanen — jangan dihapus |

---

## 4. Fase 0 — Darurat ✅ SELESAI (28 Nov 2026)

- Folder lokal disambungkan ke Git (`origin/main`); `.env` diabaikan Git.
- **Backup terenkripsi** `.github/workflows/daily-backup.yml` + `scripts/backup-db.cjs` (tabel `drops` + seluruh bucket `drop-files`, dibaca dengan service-role key). Jadwal 02:00 WIB, saat `supabase_schema.sql`/`supabase/migrations/**` berubah, dan manual. Artifact `-database` dan `-full`, AES-256 + PBKDF2 dengan secret `BACKUP_PASSPHRASE` (salinan di `.env`). Secret GitHub: `BACKUP_PASSPHRASE`, `SUPABASE_PROJECT_ID`, `SUPABASE_SERVICE_ROLE_KEY`.
- Membuka backup: `export BACKUP_PASSPHRASE=…` lalu
  `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:BACKUP_PASSPHRASE -in <nama>-database.json.enc -out backups/backup_latest.json`
  (lengkap: `-in <nama>-full.zip.enc -out backups/supabase_full_backup_latest.zip`). Restore: `node scripts/restore-db.cjs --yes`, `node scripts/restore-storage.cjs`. Hapus folder `backups/` setelah dipakai.
- Backup pertama (sebelum Fase 1) diverifikasi: dekripsi berhasil, 1 drop.

## 5. Fase 1 — Keamanan ✅ SELESAI (28 Nov 2026)

Kondisi sebelumnya: policy `FOR ALL` untuk anon di `drops` dan `storage.objects` — siapa pun yang tahu anon key bisa membaca, mengubah, dan menghapus semua drop (termasuk passphrase backup); bucket publik tanpa batas ukuran; pendaftaran akun terbuka; `config.js` tidak ter-deploy sehingga kredensial diisi manual lewat ⚙️.

- Migration `supabase/migrations/20261128000000_owner_only_access.sql` (sudah diterapkan; `supabase_schema.sql` diselaraskan):
  - `drops.owner_id` (default `auth.uid()`), `drops.file_path`; drop lama menjadi milik akun pemilik.
  - RLS: SELECT/INSERT/DELETE hanya `owner_id = auth.uid()`; tidak ada UPDATE; anon dicabut semua haknya. Batas teks 100.000 karakter.
  - Bucket `drop-files` privat, 50 MB/berkas; berkas wajib di folder `<auth.uid()>/`.
- Auth: akun pemilik dibuat (email pemilik, password acak di `.env` → `QD_OWNER_PASSWORD`), **pendaftaran publik dimatikan**, password minimal 12 karakter, `site_url` = produksi.
- Klien (`app.js`, `index.html`):
  - Layar login + tombol Keluar; sesi tersimpan per perangkat. Menu ⚙️ kredensial dan `config.js` dihapus — URL & anon key ada di `app.js` (anon key publik; data dilindungi RLS).
  - Gambar/berkas lewat signed URL (1 jam). Download = unduhan blob dengan nama asli (tanpa popup, aman untuk Safari iOS).
  - Drop yang dikirim langsung tampil dari hasil insert (tidak bergantung realtime).
  - Upload gagal simpan → berkas di storage ikut dihapus (tidak ada berkas yatim). Berkas > 50 MB ditolak sebelum diunggah.
  - "Bersihkan Semua" kini menghapus tepat item yang tampil, bukan semua baris — drop yang masuk dari perangkat lain selama jeda 5 detik tidak ikut terhapus. Gagal hapus → riwayat dimuat ulang dan ada pesan.
  - supabase-js dipin `2.119.0`.
- `server.js` lokal sebelumnya menyajikan semua berkas di folder (termasuk `/.env`); kini hanya `index.html`, `app.js`, `style.css`. Netlify: `/scripts`, `/e2e`, `/supabase`, `/docs`, `server.js`, `start.sh`, `supabase_schema.sql` → 404.
- Uji `e2e/smoke.mjs` (dulu `fase1-smoke.mjs`): login, kirim teks & gambar, signed URL, download, hapus, sesi, keluar, jumlah baris kembali semula, dan (`CHECK_RLS=1`) anon tidak bisa baca/kirim/hapus/daftar berkas/unggah/daftar akun.

> [!IMPORTANT]
> **Integrasi Supabase GitHub aktif** (check-run "Supabase Preview"): setiap berkas baru di `supabase/migrations/` **langsung diterapkan ke produksi saat di-push ke `main`** (tercatat di `supabase_migrations.schema_migrations`). Jadi push migration = perubahan produksi: minta OK dulu, dan pastikan klien yang cocok ikut di commit yang sama.

**Membaca drop sebagai AI** (jalur serah-terima): anon key tidak lagi bisa. Pakai SQL Management API (`SUPABASE_MGMT_TOKEN`) atau login dengan `QD_OWNER_EMAIL`/`QD_OWNER_PASSWORD`.

---

**Catatan 28 Nov 2026:** saat rilis Fase 1, akun Netlify mencapai batas pemakaian (ketiga situs `503 usage_exceeded`). Setelah kuota pulih, Netlify **tidak** mem-build ulang otomatis — produksi masih versi paling awal sampai commit kosong `c3efbe6` di-push (deploy ±15 detik). Bila hal ini terulang: push commit kosong atau "Trigger deploy" di dashboard Netlify, lalu pastikan `/assets/index-*.js` di produksi sama dengan `dist/index.html` lokal. Diverifikasi di produksi: `BASE_URL=https://quick-drop-gahasa.netlify.app CHECK_RLS=1 npm run test:e2e` → 27/27.

## 6. Fase 2 — Arsitektur ✅ SELESAI (28 Nov 2026)

- `app.js` (±800 baris, manipulasi DOM + `innerHTML`) diganti React + TypeScript strict (`noUnusedLocals/Parameters`). Tampilan sengaja **sama**: `style.css` → `src/styles/legacy.css` di layer CSS `legacy`; Tailwind v4 hanya theme + utilities (tanpa preflight) untuk Fase 3. Regresi visual versi lama vs baru: halaman aplikasi desktop & ponsel beda < 0,01% piksel (teks waktu); layar login kini tanpa aplikasi buram di belakangnya (aplikasi tidak dirender sebelum login).
- Struktur:
  - `src/lib/config.ts` (konstanta; `VITE_SUPABASE_*` dengan nilai bawaan), `supabase.ts` (client bertipe `Database`, auth, CRUD drop, storage), `queries.ts` (QueryClient, `useSession`, `useDrops`, `useFileSizes`, `useSignedUrl`, `useRealtimeDrops` → `setQueryData` per event + invalidasi saat tersambung ulang), `dropUtils.ts` & `format.ts` (fungsi murni + uji), `clipboard.ts`.
  - `src/hooks/`: `useComposer` (teks / multi-berkas, berkas terkirim keluar dari antrean satu per satu), `usePendingDeletes` (hapus + Batal 5 detik untuk satu item maupun Bersihkan Semua), `useGlobalPaste`.
  - `src/components/`: `LoginScreen`, `QuickDropApp`, `AppHeader`, `StorageMeter`, `Composer`, `DropCard`, `Toasts` (toast + tombol aksi, `aria-live`).
  - `src/types/database.ts` hasil generate: `npm run types:db` (`scripts/gen-db-types.cjs`, Management API) setiap ada migration.
- Perilaku yang berubah/diperbaiki: meter storage menghitung **semua** berkas pemilik (dulu hanya 40 drop terakhir); "Drop baru diterima" hanya untuk drop dari perangkat lain; drop dari perangkat lain yang masuk saat realtime terputus ikut termuat saat tersambung ulang; Copy Image memakai `ClipboardItem` berisi Promise (Safari tetap menganggapnya klik); keluar/ganti akun mengosongkan cache data; zoom tidak lagi diblokir (`user-scalable=no` dihapus); `noindex`.
- Tanpa perubahan skema/RLS (tidak ada migration di Fase 2).
- Netlify: build `npm run build`, publish `dist/` (redirect 404 untuk berkas repo tidak diperlukan lagi), Node 22, cache panjang untuk `/assets/*`.
- Lokal: `server.cjs` menyajikan `dist/` saja (path traversal & dotfile → 404, fallback SPA); `start.sh` memakai folder skripnya sendiri (bukan path laptop kantor lama) dan build otomatis bila `dist/` belum ada. `@netlify/blobs` (tak dipakai) dihapus.
- Uji: `npm test` 29 uji unit; `npm run test:e2e` 20 skenario (+7 dengan `CHECK_RLS=1`), kini termasuk paste global, Batal hapus, sinkron dua perangkat (kirim & hapus via realtime). Semua lolos terhadap build produksi lokal → database produksi; jumlah data kembali semula.

## 7. Langkah berikutnya

### Fase 3 — Redesign UI
- Tema terang & gelap, aksesibilitas (tombol berlabel, fokus, kontras AA, `user-scalable` tidak dimatikan), kurangi emoji.

### Fase 4 — Fitur (usulan)
- Kedaluwarsa otomatis drop (mis. 7/30 hari) + pembersihan storage terjadwal, pin drop permanen.
- Pratinjau teks panjang/kode, pencarian riwayat, paginasi.

### Fase 5–6
- Master Checklist 4 matriks (Web/Mobile × Light/Dark, iPhone 17 Pro Max), runner di `e2e/`.
- Rilis: berkas `LICENSE` (README menautkan MIT, `package.json` menulis ISC — pilih satu).
