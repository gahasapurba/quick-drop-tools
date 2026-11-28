# ⚡ QuickDrop Tools — Cross-Device Cloud Clipboard

Aplikasi web pribadi & lightweight tool untuk transfer file, copy-paste teks, dan gambar instan lintas perangkat (Laptop Mac ↔ HP iOS / Android) **meskipun berada di jaringan yang berbeda (beda Wi-Fi / paket data seluler)**.

Dibuat khusus untuk mengatasi keterbatasan AirDrop yang sering diblokir kebijakan kantor (MDM) serta mempermudah perpindahan data tanpa harus login WhatsApp Web berulang kali.

🌐 **Live Web Demo:** [https://quick-drop-gahasa.netlify.app](https://quick-drop-gahasa.netlify.app)

---

## ✨ Fitur Utama

- ⚡ **Realtime WebSockets (0.1s Sync):** Menggunakan Supabase Realtime Pub/Sub. Begitu kamu klik kirim di HP, pesan langsung muncul di Mac seketika tanpa perlu refresh browser.
- 📋 **1-Click Copy Teks:** Tombol cepat untuk langsung menyalin teks yang dikirim ke clipboard sistem operasi.
- 📸 **Direct Copy Image to Clipboard:** Bukan hanya tombol download biasa, terdapat tombol khusus **Copy Image** yang langsung memasukkan gambar ke clipboard macOS (Canvas PNG + `ClipboardItem`), sehingga kamu bisa langsung tekan `Cmd + V` di aplikasi lain (Word, Figma, email, Slack) tanpa perlu mencari file download.
- 📁 **Multi-File & Multi-Image Upload:** Bisa memilih dan mengunggah banyak file/foto sekaligus secara berurutan dengan indikator progres dan grid thumbnail preview.
- 💾 **Realtime Storage Meter & Safe Limits:** Menampilkan kapasitas penyimpanan aktif (1 GB limit Supabase Free Tier) dengan progress bar dan peringatan otomatis jika kapasitas mencapai 80% (warning) atau 95% (kritis).
- ↩️ **Undo / Batal Hapus (5 Detik):** Dilengkapi timer penundaan penghapusan 5 detik dengan tombol **Batal ↩️** pada toast notifikasi, mencegah data terhapus permanen jika tombol hapus atau *Bersihkan Semua* tidak sengaja terpencet.
- 📌 **Sematkan, Edit, Cari:** drop penting disematkan (tidak pernah kedaluwarsa), teks & nama berkas bisa diedit, pencarian riwayat di server, filter jenis, dan "Muat lebih banyak".
- ⏳ **Kedaluwarsa Otomatis:** masa simpan 7/30/90 hari atau tidak pernah (Pengaturan); drop yang tidak disematkan dihapus otomatis setiap malam setelah backup.
- 💻 **Label Perangkat:** setiap drop mencatat dikirim dari mana (mis. "iPhone · Safari").
- 🔐 **Khusus Pemilik:** Login Supabase Auth (sesi tersimpan per perangkat), RLS hanya pemilik, bucket privat dengan signed URL, pendaftaran akun publik ditutup.
- 🛡️ **Backup Terenkripsi:** GitHub Actions mem-backup database + storage setiap hari 02:00 WIB, dienkripsi AES-256 (repo publik).
- 🔒 **P2P One-Time Tunnel (Anti-DLP):** Skrip macOS Spotlight runner (`Quick Share.app`) menggunakan Cloudflare Tunnel terenkripsi HTTP/2 untuk mentransfer file PDF langsung dari Mac ke HP tanpa proses form upload yang terdeteksi sensor DLP.

---

## 🛠️ Tech Stack & Arsitektur

- **Frontend:** React 19 + TypeScript (strict) + Vite 6, TanStack Query 5 (data & cache), Tailwind CSS v4, ikon lucide-react
- **Desain:** konsep "Papan Kartu" (grid kartu masonry, tema terang/gelap mengikuti OS, DM Sans) — mockup di [`docs/design/fase3/`](docs/design/fase3/)
- **Database & Realtime:** [Supabase](https://supabase.com) (PostgreSQL + Realtime + Auth)
- **File Storage:** Supabase Storage (bucket privat `drop-files`, berkas di folder `<user_id>/`, dibuka lewat signed URL)
- **Hosting:** [Netlify](https://netlify.com) (build `npm run build`, publish `dist/`)
- **Uji:** Vitest (unit), Playwright (`e2e/smoke.mjs` fungsi, `e2e/visual.mjs` visual + axe-core WCAG 2.1 AA)

```
src/
  lib/        config, supabase (data layer bertipe), queries (TanStack + realtime), dropUtils, format,
              presentation (linkify, jenis berkas, masonry), clipboard, theme
  hooks/      useComposer (kirim), usePendingDeletes (hapus + batal 5 detik), useGlobalPaste
  components/ LoginScreen, QuickDropApp, AppHeader, StorageTile, Composer, DropGrid, DropCard, Toasts
  ui/         Button/IconButton, Logo
  styles/     tokens.css (warna terang/gelap), index.css (Tailwind + @theme)
  types/      database.ts (hasil generate: npm run types:db)
```

---

## 🚀 Panduan Setup & Instalasi Sendiri

### 1. Setup Supabase
1. Buat project baru di [Supabase Dashboard](https://supabase.com/dashboard).
2. Jalankan [`supabase_schema.sql`](supabase_schema.sql) di **SQL Editor** (tabel `drops`, RLS khusus pemilik, realtime, bucket privat `drop-files`).
3. **Authentication → Providers → Email**: matikan *Allow new users to sign up*, lalu buat akunmu di **Authentication → Users → Add user** (centang *Auto Confirm*).

### 2. Konfigurasi Client
Set `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (di `.env` atau variabel build), atau ganti nilai bawaannya di [`src/lib/config.ts`](src/lib/config.ts). Anon key memang publik; datanya dilindungi RLS.

Untuk skrip backup/uji, buat `.env` (tidak ikut Git): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_MGMT_TOKEN`, `BACKUP_PASSPHRASE`, `QD_OWNER_EMAIL`, `QD_OWNER_PASSWORD`. Lihat [`docs/HANDOFF.md`](docs/HANDOFF.md).

### 3. Jalankan & Deploy
```bash
npm install
npm run dev        # pengembangan: http://localhost:5173
npm test           # unit test
npm run build      # typecheck + build ke dist/
npm start          # sajikan dist/ di http://localhost:3333 (atau ./start.sh)
```
Netlify: hubungkan repo; `netlify.toml` sudah mengatur build `npm run build` dan publish `dist/`.

---

## 📱 Cara Penggunaan

1. Buka URL web app di browser laptop dan smartphone kamu, lalu **masuk** dengan akunmu (cukup sekali per perangkat; tombol 🚪 Keluar untuk mengakhiri sesi).
2. **Kirim Teks:** Ketik atau paste teks di kolom input, tekan `Cmd + Enter` atau klik **🚀 Kirim Drop**. Di perangkat lain, klik tombol **📋 Copy Teks**.
3. **Kirim Gambar / File:** Drag & drop file atau pilih dari galeri. Di laptop, klik **📸 Copy Image** untuk langsung `Cmd + V` di aplikasi tujuan.
4. **Hapus Riwayat:** Klik ikon tempat sampah `🗑️` untuk menghapus per-item, atau klik **Bersihkan Semua**. Jika tidak sengaja terpencet, segera tekan tombol **Batal ↩️** di pojok kanan bawah dalam 5 detik.

---

## 📄 Lisensi
[MIT License](LICENSE)
