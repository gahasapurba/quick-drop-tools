# Catatan Serah-Terima Pengembangan — QuickDrop

Dokumen ini merangkum status perombakan QuickDrop agar pekerjaan bisa dilanjutkan dari perangkat lain (atau sesi AI baru) tanpa kehilangan konteks. **Tidak berisi rahasia**; kredensial disimpan di `.env` lokal (tidak ikut Git).

Terakhir diperbarui: 28 November 2026 (Fase 0–6 selesai; rilis v2.0.0).

---

## 1. Cara melanjutkan di perangkat lain

1. `git pull origin main`.
2. Pastikan `.env` ada di root repo dengan: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_MGMT_TOKEN` (token akun Supabase yang sama dengan Bapekkris), `BACKUP_PASSPHRASE`, `QD_OWNER_EMAIL`, `QD_OWNER_PASSWORD`.
3. `npm install`, lalu `npm run build` (typecheck + build) dan `npm test` (unit).
4. Jalankan lokal: `npm run dev` (http://localhost:5173) atau `npm start` / `./start.sh` (sajikan `dist/` di http://localhost:3333; hanya berkas di `dist/`).
5. Uji e2e (sekali `npx playwright install chromium`): dengan server di :3333, `npm run test:e2e` (tambahkan `CHECK_RLS=1` untuk uji akses anon, `BASE_URL=https://quick-drop-gahasa.netlify.app` untuk produksi, `HEADED=1` untuk melihat browser). Audit visual + aksesibilitas 4 matriks: `node e2e/visual.mjs` (tangkapan layar ke `e2e/out/`, diabaikan Git).
6. Untuk AI (Claude Code): baca dokumen ini, lalu lanjutkan dari bagian **12. Pemeliharaan**.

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
- **Backup terenkripsi** `.github/workflows/daily-backup.yml` + `scripts/backup-db.cjs` (tabel `drops` + seluruh bucket `drop-files`, dibaca dengan service-role key). Jadwal 02:17 WIB (sebelumnya 02:00; dijalankan GitHub dengan tunda 5–6 jam, jadi digeser ke menit ganjil), saat `supabase_schema.sql`/`supabase/migrations/**` berubah, dan manual. Artifact `-database` dan `-full`, AES-256 + PBKDF2 dengan secret `BACKUP_PASSPHRASE` (salinan di `.env`). Secret GitHub: `BACKUP_PASSPHRASE`, `SUPABASE_PROJECT_ID`, `SUPABASE_SERVICE_ROLE_KEY`.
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

## 7. Fase 3 — Redesign ✅ SELESAI (28 Nov 2026)

**Konsep disetujui pemilik: C "Papan Kartu"** (dari tiga mockup: A Utilitas Bersih, B Percakapan, C Papan Kartu) — `docs/design/fase3/mockup.html` (`?c=A|B|C&theme=light|dark`) + 12 PNG web/ponsel terang/gelap. Sengaja berbeda dari Bapekkris (editorial) dan CNT (dashboard).
- Fondasi: `src/styles/tokens.css` (hex, terang/gelap, latar krem hangat `#faf8f5` / `#121110`, aksen oranye), dipetakan ke Tailwind di `src/styles/index.css` (`@theme inline`: page, surface, subtle, line, ink, muted, dim, accent*, tile*, ok/warn/danger). Kini **dengan preflight**; `legacy.css` dihapus. Font DM Sans + Geist Mono, ikon `lucide-react`.
- Kontras AA: oranye mockup `#e8590c` + teks putih hanya ±3,6:1 → tombol/tautan memakai `--accent` `#c2410c` (5,2:1); `#e8590c` hanya dekoratif (`--accent-soft`: logo, bar). `--dim` digelapkan.
- Tema mengikuti OS sampai dipilih (`src/lib/theme.ts`, kunci `qd_theme_choice`, skrip pre-paint di `index.html`, `meta theme-color` ikut).
- Tata letak: header (logo, status realtime, email, tema, sinkron, Keluar) → kotak kirim bergaris putus + tile penyimpanan gelap (≥1024px berdampingan; ponsel bertumpuk, tile jadi baris) → Riwayat + filter Semua/Teks/Gambar/Berkas + Bersihkan → grid kartu masonry 3/2/1 kolom (`columnsForWidth`), dibagi bergiliran (`distributeColumns`) agar urutan baca tetap kronologis.
- Perubahan perilaku: kotak kirim tanpa tab — teks dan lampiran dikirim bersamaan; tombol "Foto" (`accept=image/*`, kamera/galeri di HP); pratinjau lampiran (ditandai merah bila > 50 MB) bisa digeser; "Bersihkan" mengikuti filter aktif (mis. hanya gambar); teks panjang dipotong 10 baris + "Tampilkan semua"; tautan http(s) di teks bisa diklik (`linkify`, `rel=noopener noreferrer`); ikon berkas sesuai jenis; waktu relatif tak ambigu ("Baru saja", "5 mnt lalu", "3 jam lalu", "Kemarin 21.07", "28 Nov, 09.41" — dulu "10d lalu" = 10 detik); ukuran gambar di tooltip waktu; toast di bawah tengah (maks 4) dengan tombol "Batal"; emoji di UI diganti ikon.
- Aksesibilitas: semua tombol ikon berlabel (`IconButton` mewajibkan `label`), `aria-pressed` filter, progressbar penyimpanan ber-`aria-valuetext`, `aria-live` toast, fokus terlihat, `prefers-reduced-motion`, safe-area iPhone.
- Verifikasi: `e2e/visual.mjs` — 4 matriks (Web 1366×900, iPhone 17 Pro Max 440×956 @3×, terang/gelap) × login/aplikasi/kotak kirim berlampiran: **axe-core WCAG 2.1 AA 0 pelanggaran**, 0 scroll horizontal, 0 elemen keluar layar, 0 target sentuh < 24px. Temuan yang diperbaiki: tombol "Tampilkan semua" 20px, footer kartu gambar terpotong di ponsel, kotak kirim melebar karena lampiran (item grid perlu `min-w-0`). `npm test` 54 uji (lolos di 4 zona waktu), `npm run test:e2e` 20 (+7 `CHECK_RLS`).

## 8. Fase 4 — Fitur ✅ SELESAI (28 Nov 2026)

Dipilih pemilik: pin, kedaluwarsa otomatis (masa simpan **bisa diatur di aplikasi**), cari + muat lebih banyak, label perangkat, dan **edit**.
- Migration `20261128010000_pin_edit_device_retention.sql` (aditif; diuji dulu di produksi dalam transaksi yang di-rollback, lalu diterapkan otomatis saat push):
  - `drops.pinned` (semua drop lama di-pin saat migration), `drops.device` (≤ 80), `drops.updated_at` (trigger), batas `file_name` 1–255, indeks `(owner_id, pinned, created_at)`.
  - Edit: policy UPDATE pemilik + **hak per kolom** `GRANT UPDATE (content, file_name, pinned)` — owner/path/ukuran/jenis tidak bisa diubah.
  - `user_settings(owner_id, retention_days 7|30|90|NULL)`; tanpa baris = 30 hari. RLS pemilik; anon tanpa akses.
- **Kedaluwarsa**: `scripts/purge-expired.cjs` (service role; baris dulu lalu berkas; log hanya jumlah) dijalankan `.github/workflows/purge-expired.yml` lewat `workflow_run` **setelah backup sukses** (jadi yang terhapus selalu ada di backup terakhir) + manual (`dry_run` bawaan true). Purge pertama sempat gagal aman (skema belum masuk cache PostgREST beberapa detik setelah push); dry-run sesudahnya sukses di lokal & CI.
- Klien:
  - Bagian **Disematkan** di atas riwayat; menu **⋯** per kartu (Sematkan/Lepas, Edit, Hapus) — `src/ui/Menu.tsx` (portal, `role=menu`, panah/Esc; tahan resize & scroll kecil seperti toolbar Safari).
  - `src/ui/Dialog.tsx` (`<dialog>` native: focus trap & Esc bawaan; lembar bawah di ponsel). `EditDropDialog` (teks; atau nama berkas + keterangan), `SettingsDialog` (masa simpan, tombol ⚙ di header).
  - Pencarian di server (`ilike` isi & nama berkas, debounce 300 ms, Esc menghapus) + filter jenis di server; riwayat `useInfiniteQuery` 40/halaman dengan kursor `created_at` → **Muat lebih banyak**. Tile penyimpanan menghitung semua drop (`count`).
  - Label perangkat dari user agent (`deviceLabel`), tampil di kartu; peringatan "Terhapus otomatis dalam N hari" bila ≤ 3 hari.
  - Cache: pin/lepas memindahkan kartu langsung antara Disematkan & riwayat (urut waktu, `insertIntoFeed`) tanpa refetch; gema realtime UPDATE dari aksi sendiri diabaikan (dulu kartu dipasang ulang dan menu yang sedang dibuka tertutup — ditemukan e2e di produksi).
- Uji: `npm test` 76 (label perangkat, sisa hari, seleksi purge, penyisipan cache); `npm run test:e2e` 30 (+7 `CHECK_RLS`) termasuk sematkan, edit + realtime di perangkat kedua, cari + filter, muat lebih banyak (41 drop uji), masa simpan + peringatan, purge dry-run — pengaturan dikembalikan & data uji dihapus di `finally`; `node e2e/visual.mjs` kini juga menu, dialog edit, dialog pengaturan — 4 matriks, axe 0 pelanggaran.

## 9. Fase 5 — Uji Master Checklist ✅ SELESAI (28 Nov 2026)

- Runner `e2e/checklist.mjs`: **68 kasus** di 12 area (autentikasi, keamanan, kirim teks, lampiran, salin, hapus, sematkan, edit, cari & filter, realtime, penyimpanan & kedaluwarsa, tampilan) × 4 matriks: Web Light/Dark (1366×900) dan Mobile Light/Dark (iPhone 17 Pro Max 440×956 @3×). Jalankan: `BASE_URL=https://quick-drop-gahasa.netlify.app MATRIX=web-light node e2e/checklist.mjs` (`ONLY=A01,B03` untuk sebagian, `HEADED=1` untuk menonton). Hasil JSON di `e2e/checklist-out/` (diabaikan Git).
- Aturan data produksi: hanya drop bertanda "UJI OTOMATIS"/`uji-otomatis*` yang dibuat & dihapus; "Bersihkan" dan purge nyata dilewati bila ada drop asli tak tersemat; pengaturan masa simpan dikembalikan; jumlah drop/berkas/tersemat dibandingkan awal-akhir. Tangkapan layar kasus FAIL memburamkan drop asli & email.
- **Hasil akhir (produksi, commit `fc4bc62`)**: tiap matriks **63 PASS, 0 FAIL, 4 Manual, 1 N/A** (total 252 PASS dari 272 eksekusi; 100% kasus otomatis lulus). Data produksi kembali ke baseline (2 drop tersemat, 1 berkas). Hasil di Google Sheet milik pemilik: **"Master Checklist QuickDrop (Hasil Uji 28 Nov 2026)"** (tab Ringkasan berformula + Hasil Uji).
- Bug aplikasi yang ditemukan & diperbaiki di putaran ini:
  - **H06**: event realtime yang datang terlambat (mis. insert massal) disisipkan di atas riwayat tanpa melihat tanggal, dan halaman pertama yang membengkak menghilangkan "Muat lebih banyak". Kini halaman feed `{ rows, cursor, hasMore }` dihitung saat fetch dan semua sisipan urut waktu.
  - **D02**: Salin gambar gagal di Chrome untuk PNG tidak standar (decoder clipboard menolak CRC rusak). Kini gambar selalu di-encode ulang lewat canvas (EXIF ikut terbuang).
- Manual (perangkat nyata, oleh pemilik): C11 tombol Foto (kamera/galeri iPhone), D03 Salin gambar di Safari iOS, J06 purge terjadwal pertama (cek tab Actions setelah 02.30 WIB), K07 laptop kantor. N/A: L02 PWA (belum ada).

## 10. Fase 6 — Rilis ✅ SELESAI (28 Nov 2026)

- **Lisensi MIT** (`LICENSE`, © 2026 Gahasa Purba; `package.json` `license`/`author`/`repository`), sesuai README.
- **Content-Security-Policy ketat** di `netlify.toml`: `default-src 'self'; script-src 'self'` (tanpa `unsafe-inline`/`unsafe-eval`), gaya dari situs + Google Fonts, gambar dari situs/`blob:`/`data:`/Supabase, koneksi hanya ke Supabase (https + wss), `frame-ancestors 'none'`, `object-src 'none'`. Skrip pemasang tema dipindah dari inline ke `public/theme-init.js` agar tidak perlu hash. Bila domain Supabase berganti, ubah CSP juga.
- `server.cjs` mengirim header produksi dari `netlify.toml` (blok `/*`), jadi uji lokal memakai CSP yang sama.
- Checklist kini **69 kasus**: A10 juga memeriksa CSP; **L04** = tidak ada pelanggaran CSP selama seluruh uji. Pesan CSP selama audit axe tidak dihitung (axe mengambil stylesheet lintas-origin lewat fetch — perilaku alat uji, bukan aplikasi); axe disuntikkan lewat `page.evaluate` karena skrip inline diblokir CSP.
- README ditulis ulang (fitur, keamanan, teknologi, struktur, setup, pengujian, cara pakai).
- Rilis GitHub **v2.0.0** (tag di `main`).

## 11. Audit integritas & keamanan (28 Nov 2026)

- **Tabel**: hanya `drops` dan `user_settings` — keduanya terpakai (`user_settings` terisi saat masa simpan diubah; tanpa baris = 30 hari). Satu fungsi/trigger (`drops_touch_updated_at`).
- **Storage ↔ DB**: ditemukan 1 berkas yatim (`uploads/.emptyFolderPlaceholder`, sisa versi lama). Kini job harian (`scripts/purge-expired.cjs`, setelah backup) juga merekonsiliasi: berkas tak dirujuk & berumur > 1 jam dihapus, drop yang berkasnya hilang dilaporkan, dibatalkan bila yatim > 50% bucket. Setelah run: storage 0 = dirujuk 0. Alur aplikasi: hapus drop → baris lalu berkas; edit hanya nama/keterangan (isi berkas tidak berubah, jadi storage tetap); unggah gagal simpan → berkas dihapus; sisa kasus tepi (tab ditutup di tengah unggah, hapus storage gagal) dibersihkan rekonsiliasi harian.
- **Backup**: `user_settings` sebelumnya tidak ikut backup (terlewat di Fase 4) — sudah ditambahkan ke backup & restore, artifact terbaru terverifikasi berisi `drops` + `user_settings`. Workflow backup mengaktifkan ulang dirinya tiap run (keepalive) agar tidak dimatikan aturan 60 hari tanpa aktivitas GitHub; token Actions `contents: read` (+`actions: write` untuk keepalive). Actions dinaikkan ke v6 (Node 24), script Node 22.
- **Supabase**: Security Advisor 1 WARN — *leaked password protection* (HIBP) hanya untuk paket Pro, ditolak di paket gratis; risiko diterima (satu akun, password acak 24 karakter, pendaftaran ditutup). Performance Advisor 0. Akses REST anon dari origin lain 401.
- **GitHub**: secret scanning + push protection aktif (0 alert); Dependabot alerts diaktifkan — 5 alert (vitest/tinypool/@vitest/mocker, dependensi uji saja) berstatus fixed setelah vitest 3.2.7 → 4.1.12; `npm audit` 0. Riwayat Git dipindai: tidak ada token/passphrase/password/service key, hanya anon key (publik oleh desain).
- **Netlify**: CSP ketat, HSTS preload, DENY, nosniff, HTTP→HTTPS 301; berkas repo/`.env`/source map 404.
- **Audit kolom (1 Des 2026)**: 15 kolom diperiksa terhadap kode aplikasi, skrip & uji. Dua tidak terpakai dan dihapus tanpa downtime: `drops.file_url` (sisa URL publik sebelum Fase 1, 0 baris) dan `user_settings.updated_at` (diisi tapi tak pernah dibaca). Langkah 1 (commit `5ea2c38`, deploy): kode berhenti memakainya; langkah 2: migration `20261201000000_drop_unused_columns.sql` (diuji dulu dalam `BEGIN … ROLLBACK`). `scripts/restore-db.cjs` membuang/memetakan kedua kolom sehingga backup lama tetap bisa dipulihkan (diuji `restore-db.test.ts`); skrip restore kini aman di-`require` (hanya jalan bila dieksekusi langsung). Sisa kolom: `drops` (id, created_at, type, content, file_name, file_size, owner_id, file_path, pinned, device, updated_at) dan `user_settings` (owner_id, retention_days) — semuanya dipakai.
- **Disamakan dengan audit Bapekkris (30 Nov 2026)**: `main` dilindungi dari force-push & penghapusan (push biasa tetap bisa, tanpa wajib review); Dependabot *security updates* aktif (PR perbaikan otomatis, bukan hanya alert); aturan password Supabase wajib huruf kecil + besar + angka (selain min. 12). Sengaja tidak disamakan: pembatasan jenis berkas unggahan (QuickDrop memang untuk berkas apa pun, bucket privat khusus pemilik, dibuka via signed URL di domain Supabase); pencabutan EXECUTE fungsi (satu-satunya fungsi adalah fungsi trigger, tidak bisa dipanggil lewat API).

## 12. Pemeliharaan

- Kasus Manual Fase 5: **C11 tombol Foto (iPhone) dan D03 Salin gambar di Safari iOS sudah diuji pemilik di iPhone nyata — berhasil (28 Nov 2026)**; di Sheet tercatat PASS untuk Mobile, N/A untuk Web. **J06 lulus**: backup terjadwal + pemeliharaan berjalan 29 & 30 Nov 2026 (hijau, storage 0 = DB 0). **K07 N/A**: laptop kantor tidak lagi dipakai untuk project (semua project di sana dihapus pihak kantor, 30 Nov 2026) — semua pekerjaan di laptop pribadi.
- **Rotasi passphrase backup (28 Nov 2026)**: passphrase backup Bapekkris & CNT sempat terekam tanpa buram di tangkapan layar uji (sudah dihapus). Keduanya diganti (secret GitHub `BACKUP_PASSPHRASE` + `.env` laptop rumah + drop tersemat "PASSPHRASE BACKUP TERENKRIPSI"), backup baru diverifikasi hanya terbuka dengan passphrase baru (Bapekkris 15 baris, CNT 95 baris). Atas persetujuan pemilik, semua artifact backup lama yang terenkripsi dengan passphrase lama dihapus (Bapekkris 6, CNT 16); yang tersisa hanya backup baru, dan passphrase lama tidak disimpan lagi. (Laptop kantor tidak lagi dipakai, jadi tidak perlu diperbarui.) Passphrase QuickDrop sendiri tidak terdampak.
- Setiap perubahan: `npm test`, `npm run build`, checklist minimal satu matriks ke produksi; migration baru = perubahan produksi saat push (uji dulu dalam `BEGIN … ROLLBACK`), lalu `npm run types:db`.
- Catatan & rahasia pribadi (login, passphrase backup, TODO) kini di folder lokal `AI Project/_catatan-pribadi/` (di luar Git), menggantikan drop serah-terima di QuickDrop.
- **Unggahan besar (3 Des 2026)**: keluhan pemilik — bulk upload berkas 40 MB+ dari iPhone kadang halaman dimuat ulang (semua pilihan hilang) atau unggahan terhenti. Penyebab: (1) pratinjau lampiran & kartu riwayat men-decode foto ProRAW/DNG penuh (48 MP ≈ 190 MB memori per foto) → Safari menutup & memuat ulang tab; (2) unggah satu request tanpa coba ulang; (3) tarik-untuk-muat-ulang / layar mati saat menunggu. Perbaikan: pratinjau hanya JPEG/PNG/WebP/GIF/AVIF/HEIC ≤ 12 MB (`canPreviewFile`/`canPreviewDrop`), selebihnya kartu berkas (tanpa `<img>`, tanpa "Salin gambar"); unggah lewat TUS resumable (`tus-js-client`, potongan 6 MB, coba ulang otomatis, token diperbarui tiap request) dengan progres per berkas; antrean disimpan di `localStorage` (`qd_pending_uploads`) → setelah reload muncul banner "Unggahan sebelumnya terputus", pilih ulang berkas yang sama = lanjut dari offset terakhir (URL unggahan berlaku 24 jam); selama mengunggah: overscroll dimatikan, konfirmasi `beforeunload`, Wake Lock. Uji: `npm run test:resume` (20 MB, reload di tengah, lanjut dari 12 MB, 11/11). F03 checklist kini membandingkan jumlah drop tersemat dengan kondisi awal (drop serah-terima sudah dihapus pemilik).
- Bila Netlify sempat terkena batas pemakaian, deploy tidak berjalan ulang sendiri: push commit kosong atau "Trigger deploy".

## 13. Uji Chrome + Safari (10 Des 2026)
Aturan pemilik (9 Des): **setiap perubahan wajib diuji** di Chrome dan Safari, web + ponsel, terang + gelap (Android/iOS/Windows/Mac lewat emulasi; jangan memasang Xcode/Android Studio).
- `e2e/browser.mjs`: `BROWSER=chromium` (default) | `webkit` (Safari; matriks ponsel = iPhone) | `android` (Chromium mode Android). Dipakai `checklist.mjs`, `smoke.mjs`, `visual.mjs`, `resume.mjs`.
- `node e2e/safari.mjs` = **Safari asli** lewat safaridriver (sekali: `sudo safaridriver --enable` + Safari → Develop → Allow Remote Automation); login pemilik, hanya membaca/mengetik tanpa mengirim, web + ponsel × terang/gelap.
- Penyesuaian uji untuk WebKit: clipboard dibaca dari yang diserahkan aplikasi (WebKit otomatis tidak bisa izin baca clipboard; membaca clipboard memunculkan callout "Tempel" yang melanggar CSP); throttling resume lewat penahanan PATCH (tanpa CDP); dialog beforeunload WebKit butuh gestur asli → yang diuji handler-nya. `visual.mjs` sebelumnya rusak sejak CSP ketat (axe & blur disuntik inline) → `evaluate` + constructable stylesheet. E03 kini membandingkan jumlah tersemat sebelum/sesudah.
- **Perbaikan aplikasi:** rentetan event realtime (mis. 40 drop sekaligus) memicu ~80 query statistik penyimpanan → `invalidateStatsSoon` (jeda 300 ms, satu muat ulang per rentetan). Hemat egress; di Safari request yang dibatalkan tercatat sebagai error.
- Hasil 10 Des (build lokal = yang di-deploy): checklist 256/0 di Chromium, WebKit, Android; smoke 30/30 ×3; visual 4 matriks bersih ×3; resume 11/11 ×3; Safari asli 22/0; unit 90/90. Produksi kembali 0 drop / 0 berkas.
