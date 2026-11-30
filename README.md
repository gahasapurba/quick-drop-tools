# ⚡ QuickDrop — Clipboard Lintas Perangkat

Aplikasi web pribadi untuk mengirim teks, gambar, dan berkas antar laptop dan HP secara instan, **meskipun beda jaringan** (Wi-Fi kantor, Wi-Fi rumah, data seluler). Dibuat untuk menggantikan AirDrop yang sering diblokir kebijakan kantor (MDM) dan bolak-balik login WhatsApp Web.

🌐 **Produksi:** [quick-drop-gahasa.netlify.app](https://quick-drop-gahasa.netlify.app) (khusus pemilik akun)

---

## ✨ Fitur

- **Realtime antar perangkat:** drop yang dikirim dari HP langsung muncul di laptop (dan sebaliknya) tanpa refresh, lengkap dengan notifikasi. Drop yang terlewat saat offline termuat lagi saat tersambung.
- **Kirim apa saja:** teks dan lampiran sekaligus, banyak berkas/foto, seret & lepas, atau ⌘/Ctrl+V di mana saja (teks maupun gambar dari clipboard). Batas 50 MB per berkas.
- **Salin sekali klik:** salin teks, atau salin gambar langsung ke clipboard (siap ⌘V di Word, Figma, Slack). Unduh berkas dengan nama aslinya.
- **Sematkan:** drop penting tampil di bagian "Disematkan" dan tidak pernah terhapus otomatis.
- **Edit:** ubah teks, atau nama tampilan & keterangan gambar/berkas.
- **Cari & filter:** pencarian isi teks dan nama berkas (di server), filter Teks/Gambar/Berkas, dan "Muat lebih banyak" untuk riwayat lama.
- **Kedaluwarsa otomatis:** atur masa simpan 7, 30, 90 hari atau tidak pernah. Drop yang tidak disematkan dihapus setiap malam, setelah backup harian.
- **Label perangkat:** tiap drop mencatat asalnya, mis. "iPhone · Safari".
- **Hapus dengan Batal:** hapus per drop atau "Bersihkan", dengan jeda 5 detik untuk membatalkan.
- **Tampilan:** tema terang/gelap mengikuti perangkat (bisa diganti), nyaman di HP dan laptop, memenuhi WCAG 2.1 AA.

## 🔐 Keamanan

- Login **Supabase Auth**; pendaftaran akun publik ditutup. Sesi tersimpan per perangkat sampai menekan Keluar.
- **Row Level Security**: setiap drop dan berkas hanya bisa dibaca, dikirim, diubah (kolom tertentu saja), dan dihapus oleh pemiliknya. Pengunjung tanpa login tidak punya akses apa pun.
- Bucket storage **privat**; gambar & berkas dibuka lewat signed URL berumur 1 jam.
- **Content-Security-Policy** ketat (`script-src 'self'`, tanpa `unsafe-inline`), `X-Frame-Options: DENY`, `nosniff`, halaman `noindex`.
- **Backup terenkripsi** (AES-256 + PBKDF2) database + storage via GitHub Actions setiap hari sekitar 02.17 WIB (GitHub kadang menunda); repo ini publik, jadi hanya berkas terenkripsi yang diunggah.
- Anon key di kode memang publik oleh desain Supabase; keamanan data dijaga RLS.

## 🛠️ Teknologi

- **Frontend:** React 19, TypeScript (strict), Vite 6, TanStack Query 5, Tailwind CSS v4, ikon lucide-react
- **Backend:** [Supabase](https://supabase.com): PostgreSQL + RLS, Realtime, Auth, Storage
- **Hosting:** [Netlify](https://netlify.com) (build `npm run build`, publish `dist/`)
- **Otomasi:** GitHub Actions (backup terenkripsi harian, hapus drop kedaluwarsa setelah backup sukses)
- **Uji:** Vitest (unit), Playwright + axe-core (fungsi, visual, aksesibilitas, Master Checklist 4 matriks)

```
src/
  lib/        config, supabase (data layer bertipe), queries (TanStack + realtime), dropUtils, format,
              presentation (linkify, jenis berkas, label perangkat, masonry, kedaluwarsa), clipboard, theme
  hooks/      useComposer (kirim), usePendingDeletes (hapus + batal), useGlobalPaste
  components/ LoginScreen, QuickDropApp, AppHeader, StorageTile, Composer, DropGrid, DropCard,
              EditDropDialog, SettingsDialog, Toasts
  ui/         Button/IconButton, Dialog, Menu, Logo
  styles/     tokens.css (warna terang/gelap), index.css (Tailwind + @theme)
  types/      database.ts (hasil generate: npm run types:db)
supabase/     migrations/ (riwayat perubahan skema), supabase_schema.sql (blueprint lengkap, idempotent)
scripts/      backup-db, restore-db, restore-storage, purge-expired, gen-db-types
e2e/          smoke.mjs, visual.mjs, checklist.mjs
docs/         HANDOFF.md (catatan pengembangan), design/fase3/ (mockup)
```

---

## 🚀 Menjalankan Sendiri

### 1. Supabase
1. Buat project di [Supabase Dashboard](https://supabase.com/dashboard).
2. Jalankan [`supabase_schema.sql`](supabase_schema.sql) di **SQL Editor** (tabel, RLS, realtime, bucket privat `drop-files`).
3. **Authentication → Providers → Email**: matikan *Allow new users to sign up*. Buat akun di **Authentication → Users → Add user** (centang *Auto Confirm*).

### 2. Konfigurasi
Set `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (di `.env` atau variabel build), atau ganti nilai bawaan di [`src/lib/config.ts`](src/lib/config.ts). Bila memakai project lain, sesuaikan juga domain Supabase di `Content-Security-Policy` pada [`netlify.toml`](netlify.toml).

Skrip backup, purge, dan uji membaca `.env` (tidak ikut Git): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_MGMT_TOKEN`, `BACKUP_PASSPHRASE`, `QD_OWNER_EMAIL`, `QD_OWNER_PASSWORD`. Secret GitHub Actions: `BACKUP_PASSPHRASE`, `SUPABASE_PROJECT_ID`, `SUPABASE_SERVICE_ROLE_KEY`.

### 3. Jalankan & deploy
```bash
npm install
npm run dev        # pengembangan: http://localhost:5173
npm run build      # typecheck + build ke dist/
npm start          # sajikan dist/ di http://localhost:3333 dengan header produksi (atau ./start.sh)
```
Netlify: hubungkan repo; [`netlify.toml`](netlify.toml) mengatur build, publish, dan header keamanan.

> Bila integrasi Supabase GitHub aktif, migration baru di `supabase/migrations/` langsung diterapkan ke produksi saat di-push ke `main`.

## 🧪 Pengujian

```bash
npm test                                   # unit (Vitest)
npx playwright install chromium            # sekali
npm run build && npm start &               # server lokal :3333
npm run test:e2e                           # uji asap fungsi (CHECK_RLS=1 + uji akses tanpa login)
node e2e/visual.mjs                        # visual + aksesibilitas, 4 matriks
MATRIX=web-light node e2e/checklist.mjs    # Master Checklist (69 kasus); BASE_URL=… untuk produksi
```
Uji e2e berjalan pada database sungguhan: hanya membuat & menghapus data bertanda "UJI OTOMATIS" dan memastikan jumlah data kembali seperti semula.

## 📱 Cara Pakai

1. Buka QuickDrop di laptop dan HP, lalu **masuk** (sekali per perangkat).
2. **Kirim:** ketik/tempel teks atau lampirkan berkas & foto, lalu tekan **Kirim** (atau ⌘/Ctrl+Enter). Di perangkat lain, drop langsung muncul.
3. **Ambil:** tekan ikon salin untuk teks atau gambar, atau unduh berkas. Klik gambar untuk membukanya di tab baru.
4. **Kelola:** menu **⋯** di tiap kartu untuk Sematkan, Edit, atau Hapus. Atur masa simpan lewat ⚙ Pengaturan.

> *Quick Share.app* (peluncur Spotlight + Cloudflare Tunnel untuk berkas PDF) adalah alat terpisah dan tidak termasuk di repo ini.

## 📄 Lisensi
[MIT](LICENSE) © 2026 Gahasa Purba
