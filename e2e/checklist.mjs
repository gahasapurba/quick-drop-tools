// Master Checklist QuickDrop — semua kasus × 4 matriks (Web/Mobile × Terang/Gelap).
//
//   npm run build && npm start &              # atau BASE_URL=https://quick-drop-gahasa.netlify.app
//   node e2e/checklist.mjs                    # HEADED=1 menonton, ONLY=A01,B03 sebagian, MATRIX=web-light satu matriks
//
// Hasil: e2e/checklist-out/results.json (+ tangkapan layar kasus FAIL). Status: PASS / FAIL / N/A / Manual.
// Keamanan data produksi: hanya membuat & menghapus drop bertanda "UJI OTOMATIS", tidak pernah
// menekan "Bersihkan" saat ada drop lain yang tidak disematkan, mengembalikan pengaturan masa simpan,
// dan membandingkan jumlah drop/berkas di awal & akhir.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { BROWSER, browserLabel, device, engine, perms } from './browser.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = fileURLToPath(new URL('./checklist-out/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(
  readFileSync(`${ROOT}.env`, 'utf8').split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const BASE_URL = process.env.BASE_URL || 'http://localhost:3333';
const SUPA = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;
const PROJECT = SUPA.match(/https:\/\/([^.]+)\./)[1];
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const MATRIX = process.env.MATRIX || null; // mis. web-light; kosong = keempat matriks

const MATRICES = [
  { name: 'Web Light', key: 'web-light', theme: 'light', mobile: false, opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'Web Dark', key: 'web-dark', theme: 'dark', mobile: false, opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'Mobile Light', key: 'mobile-light', theme: 'light', mobile: true, opts: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  { name: 'Mobile Dark', key: 'mobile-dark', theme: 'dark', mobile: true, opts: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
];

// ---------------------------------------------------------------- helper
// WebKit (Playwright) cannot grant clipboard-read, so there the test records what the app hands to
// navigator.clipboard (the real write still runs) instead of reading the clipboard back.
const recordClipboard = (page) => page.evaluate(() => {
  const cb = navigator.clipboard; if (!cb || cb.__rec) return; cb.__rec = true;
  const wt = cb.writeText?.bind(cb), w = cb.write?.bind(cb);
  if (wt) cb.writeText = (t) => { window.__clipText = t; return wt(t).catch((e) => { window.__clipErr = String(e); throw e; }); };
  const ex = document.execCommand.bind(document);
  document.execCommand = (c, ...a) => { if (c === 'copy') window.__clipFallback = true; return ex(c, ...a); };
  if (w) cb.write = async (items) => { window.__clipTypes = []; for (const i of items) window.__clipTypes.push(...i.types); return w(items); };
});
const readClipboardText = (page) => BROWSER === 'webkit' ? page.evaluate(() => window.__clipText) : page.evaluate(() => navigator.clipboard.readText());
const readClipboardTypes = (page) => BROWSER === 'webkit' ? page.evaluate(() => window.__clipTypes || []) : page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ok(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.SUPABASE_MGMT_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query })
  });
  if (!res.ok) throw new Error(`SQL HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json();
}
const q1 = async (query) => (await sql(query))[0];
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function ownerToken() {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: env.QD_OWNER_EMAIL, password: env.QD_OWNER_PASSWORD })
  });
  ok(res.ok, `login API HTTP ${res.status}`);
  const j = await res.json();
  return { token: j.access_token, uid: j.user.id };
}

/** PNG valid (CRC benar) 24×16, warna oranye — decoder clipboard Chrome menolak PNG rusak. */
function makePng(w = 24, h = 16) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [232, 89, 12]).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = makePng();

// Buramkan isi drop asli & email sebelum tangkapan layar (rahasia tidak boleh terekam)
async function safeScreenshot(page, path) {
  await page.evaluate(() => {
    for (const c of document.querySelectorAll('[data-testid="drop-card"]')) {
      const sample = c.textContent.includes('UJI OTOMATIS') || (c.getAttribute('aria-label') || '').includes('uji-otomatis');
      if (!sample) for (const el of c.children) if (el.tagName !== 'FOOTER') el.style.filter = 'blur(8px)';
    }
    for (const el of document.querySelectorAll('[data-testid="account-email"]')) el.style.filter = 'blur(5px)';
  }).catch(() => {});
  await page.screenshot({ path }).catch(() => {});
}

async function login(page) {
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  if (await page.locator('[data-testid="login-screen"]').count()) {
    await page.fill('#loginEmail', env.QD_OWNER_EMAIL);
    await page.fill('#loginPassword', env.QD_OWNER_PASSWORD);
    await page.click('button[type="submit"]');
  }
  await page.waitForSelector('[data-testid="realtime-status"]', { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="realtime-status"]')?.textContent.includes('Realtime Terhubung'), null, { timeout: 20000 });
}

const card = (page, text) => page.locator('[data-testid="drop-card"]', { hasText: text });
async function sendText(page, text) {
  await page.fill('#dropText', text);
  await page.click('#sendDropBtn');
  await card(page, text).first().waitFor({ timeout: 10000 });
}
async function menu(page, c, item) {
  await c.getByRole('button', { name: 'Aksi lain' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
async function toast(page, re, timeout = 6000) {
  await page.locator('[data-testid="toast"]', { hasText: re }).first().waitFor({ timeout });
}
// axe-core mengambil stylesheet lintas-origin (fetch) untuk sebagian aturan; CSP aplikasi memblokirnya.
// Pesan CSP selama audit berasal dari alat uji, bukan aplikasi, jadi tidak dihitung di L04.
let auditing = false;
async function axe(page) {
  auditing = true;
  try {
    return await runAxe(page);
  } finally {
    await sleep(300);
    auditing = false;
  }
}
async function runAxe(page) {
  // page.evaluate tidak terkena CSP halaman (addScriptTag inline diblokir oleh script-src 'self')
  if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) await page.evaluate(AXE);
  return page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return r.violations.map((v) => `${v.id}×${v.nodes.length}`);
  });
}
function domAudit() {
  const issues = [];
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) issues.push(`scroll horizontal ${document.documentElement.scrollWidth}>${vw}`);
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    if ((r.right > vw + 1 || r.left < -1) && !el.closest('[aria-label="Lampiran"], [role="group"]')) issues.push(`keluar layar <${el.tagName.toLowerCase()}>`);
    if (el.matches('button, input, textarea') && (r.width < 24 || r.height < 24)) issues.push(`target kecil ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return [...new Set(issues)];
}

// ---------------------------------------------------------------- kasus uji
// run(ctx) → string catatan (PASS) atau throw (FAIL). manual/na → tidak dijalankan.
const CASES = [
  // A. Autentikasi & akses
  { id: 'A01', area: 'Autentikasi', title: 'Layar login tampil sebelum masuk; riwayat tidak dimuat', expected: 'Form email+password, tanpa kartu drop',
    run: async ({ fresh }) => { const p = await fresh(); await p.goto(BASE_URL); await p.waitForSelector('[data-testid="login-screen"]'); ok(await p.locator('[data-testid="drop-card"]').count() === 0, 'kartu tampil sebelum login'); } },
  { id: 'A02', area: 'Autentikasi', title: 'Email/password kosong ditolak dengan pesan', expected: '"Email dan password wajib diisi."',
    run: async ({ fresh }) => { const p = await fresh(); await p.goto(BASE_URL); await p.click('button[type="submit"]'); ok((await p.textContent('.login-error')).includes('wajib diisi'), 'pesan tidak muncul'); } },
  { id: 'A03', area: 'Autentikasi', title: 'Password salah ditolak', expected: '"Email atau password salah."',
    run: async ({ fresh }) => { const p = await fresh(); await p.goto(BASE_URL); await p.fill('#loginEmail', env.QD_OWNER_EMAIL); await p.fill('#loginPassword', 'salah-sekali-12345'); await p.click('button[type="submit"]'); await p.waitForFunction(() => document.querySelector('.login-error')?.textContent.includes('salah'), null, { timeout: 10000 }); } },
  { id: 'A04', area: 'Autentikasi', title: 'Login pemilik berhasil, email & status realtime tampil', expected: 'Masuk ke aplikasi, "Realtime Terhubung"',
    run: async ({ page, m }) => { ok(await page.getByTestId('realtime-status').textContent() === 'Realtime Terhubung', 'status realtime'); if (!m.mobile) ok(await page.getByTestId('account-email').textContent() === env.QD_OWNER_EMAIL, 'email'); } },
  { id: 'A05', area: 'Autentikasi', title: 'Sesi tetap tersimpan setelah muat ulang', expected: 'Tidak diminta login lagi',
    run: async ({ page }) => { await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('[data-testid="realtime-status"]', { timeout: 15000 }); ok(await page.locator('[data-testid="login-screen"]').count() === 0, 'diminta login'); } },
  { id: 'A06', area: 'Autentikasi', title: 'Keluar mengunci aplikasi & mengosongkan riwayat', expected: 'Kembali ke layar login, tanpa kartu',
    run: async ({ fresh }) => { const p = await fresh(); await login(p); await p.click('button[title^="Keluar"]'); await p.waitForSelector('[data-testid="login-screen"]'); ok(await p.locator('[data-testid="drop-card"]').count() === 0, 'kartu tersisa'); } },
  { id: 'A07', area: 'Keamanan', title: 'Pengunjung tanpa login tidak bisa membaca/mengirim/menghapus drop', expected: 'REST anon 401/0 baris, jumlah drop tetap',
    run: async () => {
      const h = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' };
      const before = (await q1('select count(*)::int n from public.drops')).n;
      const r = await fetch(`${SUPA}/rest/v1/drops?select=id`, { headers: h }); const rows = r.ok ? await r.json() : [];
      const i = await fetch(`${SUPA}/rest/v1/drops`, { method: 'POST', headers: h, body: JSON.stringify({ type: 'text', content: 'UJI OTOMATIS anon' }) });
      await fetch(`${SUPA}/rest/v1/drops?id=not.is.null`, { method: 'DELETE', headers: h });
      ok(rows.length === 0 && !i.ok && (await q1('select count(*)::int n from public.drops')).n === before, `baca ${rows.length}, kirim ${i.status}`);
      return `baca ${r.status}, kirim ${i.status}`;
    } },
  { id: 'A08', area: 'Keamanan', title: 'Pengunjung tanpa login tidak bisa melihat/mengunggah berkas; bucket privat', expected: 'Daftar kosong, unggah ditolak, bucket privat 50 MB',
    run: async () => {
      const h = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' };
      const l = await (await fetch(`${SUPA}/storage/v1/object/list/drop-files`, { method: 'POST', headers: h, body: JSON.stringify({ prefix: '', limit: 50 }) })).json();
      const u = await fetch(`${SUPA}/storage/v1/object/drop-files/uploads/uji-otomatis.png`, { method: 'POST', headers: { ...h, 'Content-Type': 'image/png' }, body: PNG });
      const b = await q1("select public, file_size_limit from storage.buckets where id='drop-files'");
      ok(Array.isArray(l) && l.length === 0 && !u.ok && b.public === false && Number(b.file_size_limit) === 52428800, 'akses storage terbuka');
    } },
  { id: 'A09', area: 'Keamanan', title: 'Pendaftaran akun publik ditutup', expected: 'Signup ditolak',
    run: async () => { const r = await fetch(`${SUPA}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `uji-otomatis-${Date.now()}@example.com`, password: 'UjiOtomatis12345' }) }); ok(!r.ok, `HTTP ${r.status}`); return `HTTP ${r.status}`; } },
  { id: 'A10', area: 'Keamanan', title: 'Header keamanan (CSP ketat, X-Frame-Options, nosniff) & berkas non-aplikasi tidak terbuka di web', expected: "CSP script-src 'self', frame-ancestors 'none'; DENY; nosniff; /.env & skrip 404",
    run: async () => {
      const r = await fetch(BASE_URL); const xfo = r.headers.get('x-frame-options'); const nos = r.headers.get('x-content-type-options'); const csp = r.headers.get('content-security-policy') || '';
      // Netlify: 404; server lokal: fallback index.html. Yang penting isi berkas tidak pernah tersaji.
      const leak = async (path) => { const x = await fetch(`${BASE_URL}${path}`); const t = await x.text(); return x.status === 200 && !t.includes('<div id="root">'); };
      const envLeak = await leak('/.env'); const scLeak = await leak('/scripts/backup-db.cjs'); const srcLeak = await leak('/src/lib/supabase.ts');
      ok(xfo === 'DENY' && nos === 'nosniff' && !envLeak && !scLeak && !srcLeak, `xfo=${xfo} nosniff=${nos} bocor: .env=${envLeak} skrip=${scLeak} src=${srcLeak}`);
      ok(csp.includes("script-src 'self'") && !csp.includes('unsafe-inline') && !csp.includes('unsafe-eval') && csp.includes("frame-ancestors 'none'"), `CSP: ${csp.slice(0, 120)}`);
    } },

  // B. Kirim teks
  { id: 'B01', area: 'Kirim teks', title: 'Kirim teks dengan tombol Kirim', expected: 'Kartu langsung muncul, kotak teks kosong, toast "Terkirim"',
    run: async ({ page, mark }) => { await sendText(page, `${mark} B01`); ok(await page.inputValue('#dropText') === '', 'kotak tidak kosong'); await toast(page, /Terkirim/); } },
  { id: 'B02', area: 'Kirim teks', title: 'Kirim dengan ⌘/Ctrl+Enter', expected: 'Terkirim tanpa klik',
    run: async ({ page, mark }) => { await page.fill('#dropText', `${mark} B02`); await page.press('#dropText', 'Control+Enter'); await card(page, `${mark} B02`).waitFor({ timeout: 10000 }); } },
  { id: 'B03', area: 'Kirim teks', title: 'Teks kosong/spasi saja ditolak', expected: 'Toast error, tidak ada drop baru',
    run: async ({ page }) => { const n = (await q1('select count(*)::int n from public.drops')).n; await page.fill('#dropText', '    '); await page.click('#sendDropBtn'); await toast(page, /Tulis teks atau lampirkan/); ok((await q1('select count(*)::int n from public.drops')).n === n, 'drop tersimpan'); await page.fill('#dropText', ''); } },
  { id: 'B04', area: 'Kirim teks', title: 'Teks > 100.000 karakter ditolak', expected: 'Toast batas karakter',
    run: async ({ page }) => { await page.evaluate(() => { const t = document.getElementById('dropText'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'x'.repeat(100001)); t.dispatchEvent(new Event('input', { bubbles: true })); }); await page.click('#sendDropBtn'); await toast(page, /maksimal 100\.000/); await page.fill('#dropText', ''); } },
  { id: 'B05', area: 'Kirim teks', title: 'Paste global (di luar kolom) mengisi kotak teks', expected: 'Isi clipboard masuk ke kotak, toast info',
    run: async ({ page, mark }) => { await page.getByRole('heading', { name: 'Riwayat' }).click(); await page.evaluate((t) => { const d = new DataTransfer(); d.setData('text/plain', t); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }, `${mark} B05`); ok(await page.inputValue('#dropText') === `${mark} B05`, 'tidak terisi'); await page.fill('#dropText', ''); } },
  { id: 'B06', area: 'Kirim teks', title: 'Baris baru dipertahankan & tautan bisa diklik', expected: 'Teks multi-baris utuh, tautan http(s) membuka tab baru',
    run: async ({ page, mark }) => {
      await sendText(page, `${mark} B06\nbaris kedua https://example.com/uji?a=1, selesai`);
      const c = card(page, `${mark} B06`); const a = c.locator('a[href="https://example.com/uji?a=1"]');
      ok(await a.count() === 1 && await a.getAttribute('target') === '_blank' && (await a.getAttribute('rel')).includes('noopener'), 'tautan salah');
      ok((await c.locator('p').first().innerText()).includes('\nbaris kedua'), 'baris baru hilang');
    } },
  { id: 'B07', area: 'Kirim teks', title: 'Teks panjang dipotong 10 baris + "Tampilkan semua"/"Ringkas"', expected: 'Tombol muncul & bekerja',
    run: async ({ page, mark }) => { await sendText(page, `${mark} B07 ` + 'kalimat panjang untuk uji pemotongan teks. '.repeat(40)); const c = card(page, `${mark} B07`); await c.getByRole('button', { name: 'Tampilkan semua' }).click(); await c.getByRole('button', { name: 'Ringkas' }).click(); } },
  { id: 'B08', area: 'Kirim teks', title: 'Label perangkat & waktu "Baru saja" tampil di kartu', expected: 'Mis. "Mac · Chrome"; tersimpan di DB',
    run: async ({ page, mark }) => { await sendText(page, `${mark} B08`); const d = await card(page, `${mark} B08`).getByTestId('drop-device').textContent(); const db = (await q1(`select device from public.drops where content = ${lit(`${mark} B08`)}`)).device; ok(d === db && d.includes(' · '), `kartu=${d} db=${db}`); ok((await card(page, `${mark} B08`).locator('time').textContent()).includes('Baru saja'), 'waktu'); return d; } },

  // C. Lampiran
  { id: 'C01', area: 'Lampiran', title: 'Pilih beberapa berkas → pratinjau lampiran', expected: 'Chip per berkas dengan nama & ukuran',
    run: async ({ page }) => { await page.setInputFiles('[data-testid="file-input"]', [{ name: 'uji-otomatis-a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') }, { name: 'uji-otomatis-b.png', mimeType: 'image/png', buffer: PNG }]); ok(await page.getByRole('list', { name: 'Lampiran' }).getByRole('listitem').count() === 2, 'chip ≠ 2'); } },
  { id: 'C02', area: 'Lampiran', title: 'Batalkan satu lampiran & hapus semua lampiran', expected: 'Chip berkurang lalu hilang',
    run: async ({ page }) => { await page.getByLabel('Batalkan uji-otomatis-a.txt').click(); ok(await page.getByRole('list', { name: 'Lampiran' }).getByRole('listitem').count() === 1, 'tidak berkurang'); await page.getByRole('button', { name: 'Hapus semua lampiran' }).click(); ok(await page.getByRole('list', { name: 'Lampiran' }).count() === 0, 'masih ada'); } },
  { id: 'C03', area: 'Lampiran', title: 'Berkas > 50 MB ditandai merah & ditolak sebelum unggah', expected: '"Lebih dari 50 MB", toast batas',
    run: async ({ page }) => {
      await page.evaluate(() => { const f = new File([new Uint8Array(1)], 'uji-otomatis-besar.bin'); Object.defineProperty(f, 'size', { value: 60 * 1024 * 1024 }); const dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('[data-testid="file-input"]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
      await page.getByText('Lebih dari 50 MB').waitFor(); await page.click('#sendDropBtn'); await toast(page, /Maks 50 MB/); await page.getByRole('button', { name: 'Hapus semua lampiran' }).click();
    } },
  { id: 'C04', area: 'Lampiran', title: 'Kirim gambar: tampil via signed URL, disimpan di folder pemilik', expected: 'Gambar termuat; path <uid>/…',
    run: async ({ page, mark, st }) => {
      const name = `uji-otomatis-${Date.now()}.png`; st.img = name; // tanpa ':' (disanitasi browser saat unduh)
      await page.setInputFiles('[data-testid="file-input"]', { name, mimeType: 'image/png', buffer: PNG }); await page.click('#sendDropBtn');
      await page.waitForFunction((n) => { const i = document.querySelector(`img[alt="${n}"]`); return i && i.complete && i.naturalWidth > 0; }, name, { timeout: 15000 });
      ok((await page.locator(`img[alt="${name}"]`).getAttribute('src')).includes('/object/sign/drop-files/'), 'bukan signed URL');
      const r = await q1(`select file_path, owner_id::text o from public.drops where file_name = ${lit(name)}`); ok(r.file_path.startsWith(`${r.o}/`), 'folder salah');
    } },
  { id: 'C05', area: 'Lampiran', title: 'Unduh gambar menyimpan berkas utuh dengan nama asli', expected: 'Nama & isi sama',
    run: async ({ page, st }) => { const c = page.locator('[data-testid="drop-card"]', { has: page.locator(`img[alt="${st.img}"]`) }); const [dl] = await Promise.all([page.waitForEvent('download'), c.getByRole('button', { name: 'Unduh' }).click()]); ok(dl.suggestedFilename() === st.img && readFileSync(await dl.path()).equals(PNG), 'berkas beda'); } },
  { id: 'C06', area: 'Lampiran', title: 'Klik gambar membuka signed URL di tab baru', expected: 'Tab baru /object/sign/',
    run: async ({ page, ctx, st }) => { const [p] = await Promise.all([ctx.waitForEvent('page'), page.locator(`img[alt="${st.img}"]`).click()]); ok(p.url().includes('/object/sign/drop-files/'), p.url()); await p.close(); } },
  { id: 'C07', area: 'Lampiran', title: 'Kirim teks + berkas sekaligus', expected: '2 drop terkirim, toast "2 item terkirim"',
    run: async ({ page, mark }) => { await page.fill('#dropText', `${mark} C07`); await page.setInputFiles('[data-testid="file-input"]', { name: `uji-otomatis-${Date.now()}-c07.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 uji') }); await page.click('#sendDropBtn'); await toast(page, /2 item terkirim/, 15000); await card(page, `${mark} C07`).waitFor(); } },
  { id: 'C08', area: 'Lampiran', title: 'Kartu berkas: ikon sesuai jenis, ukuran & ekstensi', expected: 'Mis. "… · PDF"',
    run: async ({ page }) => { const c = page.locator('[data-testid="drop-card"]', { hasText: '-c07.pdf' }).first(); ok((await c.textContent()).includes('· PDF'), 'ekstensi tidak tampil'); } },
  { id: 'C09', area: 'Lampiran', title: 'Paste gambar dari clipboard → jadi lampiran', expected: 'Chip lampiran + toast',
    run: async ({ page }) => { await page.getByRole('heading', { name: 'Riwayat' }).click(); await page.evaluate(async () => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'clip.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }); await toast(page, /Gambar dari clipboard dilampirkan/); await page.getByRole('button', { name: 'Hapus semua lampiran' }).click(); } },
  { id: 'C10', area: 'Lampiran', title: 'Seret & lepas berkas ke kotak kirim', expected: 'Jadi lampiran',
    run: async ({ page }) => { const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'uji-otomatis-seret.txt', { type: 'text/plain' })); return d; }); const box = page.getByRole('region', { name: 'Kirim drop' }); await box.dispatchEvent('dragover', { dataTransfer: dt }); await box.dispatchEvent('drop', { dataTransfer: dt }); await page.getByText('uji-otomatis-seret.txt').waitFor(); await page.getByRole('button', { name: 'Hapus semua lampiran' }).click(); } },
  { id: 'C11', area: 'Lampiran', title: 'Tombol "Foto" membuka kamera/galeri di iPhone', expected: 'Pilihan kamera & galeri', manual: 'Perlu iPhone nyata (input accept=image/*)' },

  // D. Salin
  { id: 'D01', area: 'Salin', title: 'Salin teks ke clipboard', expected: 'Isi clipboard = isi drop, toast',
    run: async ({ page, mark }) => { const c = card(page, `${mark} B01`); await recordClipboard(page); await c.getByRole('button', { name: 'Salin teks' }).click(); await toast(page, /Teks disalin/); ok(await readClipboardText(page) === `${mark} B01`, 'clipboard beda'); const fb = await page.evaluate(() => ({ fallback: !!window.__clipFallback, err: window.__clipErr || '' })); return fb.fallback ? `fallback execCommand (${fb.err})` : 'Clipboard API'; } },
  { id: 'D02', area: 'Salin', title: 'Salin gambar ke clipboard (Chrome)', expected: 'Clipboard berisi image/png',
    run: async ({ page, st }) => { const c = page.locator('[data-testid="drop-card"]', { has: page.locator(`img[alt="${st.img}"]`) }); await recordClipboard(page); await c.getByRole('button', { name: 'Salin gambar' }).click(); await toast(page, /Gambar disalin|tidak bisa menyalin/); const types = await readClipboardTypes(page); ok(types.includes('image/png'), types.join(',')); } },
  { id: 'D03', area: 'Salin', title: 'Salin gambar di Safari iPhone & paste di aplikasi lain', expected: 'Gambar ter-paste', manual: 'Perlu Safari iOS nyata' },

  // E. Hapus
  { id: 'E01', area: 'Hapus', title: 'Hapus lewat menu ⋯ lalu Batal → drop kembali', expected: 'Kartu kembali, tetap ada di DB',
    run: async ({ page, mark }) => { await sendText(page, `${mark} E01`); const c = card(page, `${mark} E01`); await menu(page, c, 'Hapus'); await c.waitFor({ state: 'detached' }); await page.getByRole('button', { name: 'Batal', exact: true }).click(); await c.waitFor(); await sleep(5600); ok((await q1(`select count(*)::int n from public.drops where content = ${lit(`${mark} E01`)}`)).n === 1, 'terhapus'); } },
  { id: 'E02', area: 'Hapus', title: 'Hapus permanen setelah 5 detik (baris + berkas storage)', expected: 'Baris & berkas hilang',
    run: async ({ page, st }) => { const r = await q1(`select file_path from public.drops where file_name = ${lit(st.img)}`); const c = page.locator('[data-testid="drop-card"]', { has: page.locator(`img[alt="${st.img}"]`) }); await menu(page, c, 'Hapus'); await sleep(6500); const n = (await q1(`select count(*)::int n from public.drops where file_name = ${lit(st.img)}`)).n; const f = (await q1(`select count(*)::int n from storage.objects where bucket_id='drop-files' and name = ${lit(r.file_path)}`)).n; ok(n === 0 && f === 0, `baris ${n}, berkas ${f}`); } },
  { id: 'E03', area: 'Hapus', title: '"Bersihkan" menghapus yang tampil kecuali yang disematkan; bisa dibatalkan', expected: 'Toast jumlah; Batal mengembalikan; drop tersemat tetap',
    run: async ({ page, mark }) => {
      const others = (await q1(`select count(*)::int n from public.drops where not pinned and content not like 'UJI OTOMATIS%' and coalesce(file_name,'') not like 'uji-otomatis%'`)).n;
      if (others > 0) return 'dilewati aman: ada drop asli yang tidak disematkan (tidak boleh tersentuh)';
      const pinnedBefore = (await q1('select count(*)::int n from public.drops where pinned')).n;
      await page.getByLabel('Cari di riwayat').fill(mark); await page.getByText(/hasil untuk/).waitFor();
      await page.getByRole('button', { name: /Bersihkan drop yang tampil/ }).click(); await toast(page, /drop dihapus dalam 5 detik/);
      await page.getByRole('button', { name: 'Batal', exact: true }).click(); await sleep(5600);
      ok((await q1(`select count(*)::int n from public.drops where content like ${lit(`${mark}%`)}`)).n > 0, 'terhapus walau dibatalkan');
      const pinnedAfter = (await q1('select count(*)::int n from public.drops where pinned')).n;
      ok(pinnedAfter === pinnedBefore, `drop tersemat berubah: ${pinnedBefore} → ${pinnedAfter}`);
      await page.getByLabel('Hapus pencarian').click();
    } },

  // F. Sematkan
  { id: 'F01', area: 'Sematkan', title: 'Sematkan → pindah ke "Disematkan", pinned=true', expected: 'Kartu di bagian Disematkan',
    run: async ({ page, mark }) => { const c = card(page, `${mark} B02`); await menu(page, c, 'Sematkan'); await page.getByRole('region', { name: /Disematkan/ }).locator('[data-testid="drop-card"]', { hasText: `${mark} B02` }).waitFor(); ok((await q1(`select pinned from public.drops where content = ${lit(`${mark} B02`)}`)).pinned === true, 'DB'); } },
  { id: 'F02', area: 'Sematkan', title: 'Lepas sematan → kembali ke riwayat sesuai urutan waktu', expected: 'Keluar dari Disematkan',
    run: async ({ page, mark }) => { const c = card(page, `${mark} B02`); await menu(page, c, 'Lepas sematan'); await page.waitForFunction((t) => ![...document.querySelectorAll('section[aria-labelledby="pinned-title"] [data-testid="drop-card"]')].some((x) => x.textContent.includes(t)), `${mark} B02`); ok((await q1(`select pinned from public.drops where content = ${lit(`${mark} B02`)}`)).pinned === false, 'DB'); } },
  { id: 'F03', area: 'Sematkan', title: 'Drop tersemat milik pemilik tidak tersentuh uji', expected: 'Jumlah drop tersemat (bukan uji) sama seperti di awal',
    run: async () => { const n = (await q1("select count(*)::int n from public.drops where pinned and coalesce(content,'') not like 'UJI OTOMATIS%' and coalesce(file_name,'') not like 'uji-otomatis-%'")).n; ok(n === START_PINNED, `pinned=${n}, awal=${START_PINNED}`); return `${n} tersemat`; } },

  // G. Edit
  { id: 'G01', area: 'Edit', title: 'Edit teks tersimpan, label "diedit"', expected: 'Isi baru tampil, updated_at terisi',
    run: async ({ page, mark }) => { const c = card(page, `${mark} B08`); await menu(page, c, 'Edit'); await page.fill('#editContent', `${mark} B08 (diedit)`); await page.getByRole('button', { name: 'Simpan' }).click(); await card(page, '(diedit)').first().waitFor(); const r = await q1(`select updated_at is not null e from public.drops where content = ${lit(`${mark} B08 (diedit)`)}`); ok(r?.e, 'DB'); ok((await card(page, `${mark} B08`).textContent()).includes('diedit'), 'label'); } },
  { id: 'G02', area: 'Edit', title: 'Teks kosong saat edit ditolak; Batal tidak mengubah', expected: 'Pesan error; isi tetap',
    run: async ({ page, mark }) => { const c = card(page, `${mark} B08`); await menu(page, c, 'Edit'); await page.fill('#editContent', '  '); await page.getByRole('button', { name: 'Simpan' }).click(); await page.getByText('Teks tidak boleh kosong.').waitFor(); await page.getByRole('button', { name: 'Batal' }).click(); await page.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {}); ok(await card(page, `${mark} B08 (diedit)`).count() === 1, 'isi berubah'); } },
  { id: 'G03', area: 'Edit', title: 'Esc menutup dialog edit', expected: 'Dialog tertutup',
    run: async ({ page, mark }) => { await menu(page, card(page, `${mark} B08`), 'Edit'); await page.locator('dialog[open]').waitFor(); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); } },
  { id: 'G04', area: 'Edit', title: 'Ubah nama berkas & keterangan', expected: 'Nama tampilan baru, keterangan tampil',
    run: async ({ page }) => { const c = page.locator('[data-testid="drop-card"]', { hasText: '-c07.pdf' }).first(); await menu(page, c, 'Edit'); const nn = `uji-otomatis-dinamai-${Date.now()}.pdf`; await page.fill('#editFileName', nn); await page.getByRole('button', { name: 'Simpan' }).click(); await page.locator('[data-testid="drop-card"]', { hasText: nn }).waitFor(); ok((await q1(`select count(*)::int n from public.drops where file_name = ${lit(nn)}`)).n === 1, 'DB'); } },

  // H. Cari, filter, paginasi
  { id: 'H01', area: 'Cari & filter', title: 'Cari teks (di server) menampilkan yang cocok saja', expected: '1 hasil untuk kata unik',
    run: async ({ page, mark }) => { await page.getByLabel('Cari di riwayat').fill(`${mark} B06`); await page.getByText(/hasil untuk/).waitFor(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="drop-card"]').length === 1, null, { timeout: 10000 }); } },
  { id: 'H02', area: 'Cari & filter', title: 'Cari nama berkas', expected: 'Kartu berkas ditemukan',
    run: async ({ page }) => { await page.getByLabel('Cari di riwayat').fill('uji-otomatis-dinamai'); await page.waitForFunction(() => document.querySelectorAll('[data-testid="drop-card"]').length >= 1 && /hasil untuk/.test(document.body.textContent), null, { timeout: 10000 }); } },
  { id: 'H03', area: 'Cari & filter', title: 'Cari karakter khusus ( , " % ) tidak error', expected: 'Tanpa pesan gagal',
    run: async ({ page }) => { for (const s of ['a,b', '(x)', '"kutip"', '100%', 'a_b\\c']) { await page.getByLabel('Cari di riwayat').fill(s); await page.getByText(/hasil untuk/).waitFor(); ok(await page.getByText('Gagal mengambil riwayat').count() === 0, `gagal untuk ${s}`); } } },
  { id: 'H04', area: 'Cari & filter', title: 'Tidak ditemukan & Esc menghapus pencarian', expected: '"Tidak ditemukan"; Esc mengosongkan',
    run: async ({ page }) => { await page.getByLabel('Cari di riwayat').fill('zzz-tidak-ada-qwerty'); await page.getByText('Tidak ditemukan').waitFor(); await page.getByLabel('Cari di riwayat').press('Escape'); ok(await page.getByLabel('Cari di riwayat').inputValue() === '', 'tidak kosong'); } },
  { id: 'H05', area: 'Cari & filter', title: 'Filter Teks/Gambar/Berkas hanya menampilkan jenisnya', expected: 'Jenis kartu sesuai filter',
    run: async ({ page }) => { await page.getByRole('button', { name: 'Berkas', exact: true }).last().click(); await page.waitForTimeout(800); const labels = await page.locator('[data-testid="drop-card"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))); ok(labels.length > 0 && labels.every((l) => l.startsWith('Berkas')), labels.join('|')); await page.getByRole('button', { name: 'Semua', exact: true }).click(); } },
  { id: 'H06', area: 'Cari & filter', title: '"Muat lebih banyak" memuat halaman berikutnya (> 40 drop)', expected: 'Jumlah kartu bertambah',
    run: async ({ page, mark, uid }) => {
      await sql(`insert into public.drops (type, content, owner_id, created_at) select 'text', ${lit(`${mark} massal `)} || g, '${uid}', now() - interval '2 days' - (g || ' minutes')::interval from generate_series(1, 42) g`);
      await page.reload({ waitUntil: 'networkidle' }); const more = page.getByRole('button', { name: 'Muat lebih banyak' }); await more.waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500); // event realtime susulan dari insert massal
      const before = await page.locator('[data-testid="drop-card"]').count(); await more.click();
      const grew = await page.waitForFunction((n) => document.querySelectorAll('[data-testid="drop-card"]').length > n, before, { timeout: 15000 }).then(() => true, () => false);
      const after = await page.locator('[data-testid="drop-card"]').count();
      ok(grew && await page.getByText(`${mark} massal 42`, { exact: true }).count() === 1, `sebelum ${before}, sesudah ${after}`);
      await sql(`delete from public.drops where content like ${lit(`${mark} massal %`)}`);
    } },

  // I. Realtime & multi-perangkat
  { id: 'I01', area: 'Realtime', title: 'Drop dari perangkat lain muncul tanpa refresh + notifikasi', expected: 'Kartu & toast "Drop baru diterima"',
    run: async ({ page, mark, api }) => { await api.insert(`${mark} I01 dari perangkat lain`); await card(page, `${mark} I01`).waitFor({ timeout: 15000 }); await toast(page, /Drop baru diterima/, 8000); } },
  { id: 'I02', area: 'Realtime', title: 'Edit di perangkat lain ikut berubah', expected: 'Isi kartu terbarui',
    run: async ({ page, mark, api }) => { await api.update(`${mark} I01 dari perangkat lain`, `${mark} I01 diubah perangkat lain`); await card(page, `${mark} I01 diubah`).waitFor({ timeout: 15000 }); } },
  { id: 'I03', area: 'Realtime', title: 'Hapus di perangkat lain ikut hilang', expected: 'Kartu hilang',
    run: async ({ page, mark, api }) => { await api.remove(`${mark} I01 diubah perangkat lain`); await card(page, `${mark} I01`).waitFor({ state: 'detached', timeout: 15000 }); } },
  { id: 'I04', area: 'Realtime', title: 'Tombol Sinkron memuat drop yang terlewat saat offline', expected: 'Drop muncul setelah online + Sinkron',
    run: async ({ page, ctx, mark, api }) => { await ctx.setOffline(true); await api.insert(`${mark} I04 saat offline`); await sleep(1500); await ctx.setOffline(false); await page.getByRole('button', { name: 'Sinkron ulang' }).click(); await card(page, `${mark} I04`).waitFor({ timeout: 20000 }); } },

  // J. Penyimpanan & kedaluwarsa
  { id: 'J01', area: 'Penyimpanan', title: 'Tile penyimpanan: ukuran, jumlah drop, persen', expected: 'Angka sesuai DB',
    run: async ({ page }) => { await page.reload({ waitUntil: 'networkidle' }); await page.getByTestId('storage-value').waitFor(); const total = (await q1('select count(*)::int n from public.drops')).n; await page.waitForFunction((n) => document.body.textContent.includes(`${n} drop`), total, { timeout: 10000 }); return `${total} drop`; } },
  { id: 'J02', area: 'Penyimpanan', title: 'Peringatan storage ≥ 80% / ≥ 95%', expected: 'Banner kuning/merah', note: 'Diuji unit (storageUsage: 80%/94,9%/95%) — mengisi 800 MB nyata tidak praktis',
    run: async () => { const r = spawnSync('npx', ['vitest', 'run', 'src/lib/dropUtils.test.ts'], { cwd: ROOT, encoding: 'utf8' }); ok(r.status === 0, 'unit gagal'); return 'diuji unit (storageUsage 80/95%)'; } },
  { id: 'J03', area: 'Kedaluwarsa', title: 'Ubah masa simpan di Pengaturan tersimpan', expected: 'retention_days = 7 di DB',
    run: async ({ page, uid }) => { await page.getByRole('button', { name: 'Pengaturan' }).click(); await page.getByRole('radio', { name: /7 hari/ }).click(); await page.waitForFunction(() => document.querySelector('[role="radio"][aria-checked="true"]')?.textContent.includes('7 hari')); await page.getByRole('button', { name: 'Selesai' }).click(); ok((await q1(`select retention_days d from public.user_settings where owner_id = '${uid}'`))?.d === 7, 'DB'); } },
  { id: 'J04', area: 'Kedaluwarsa', title: 'Peringatan "Terhapus otomatis dalam N hari" pada drop hampir kedaluwarsa', expected: 'Peringatan tampil',
    run: async ({ page, mark, uid }) => { await sql(`insert into public.drops (type, content, owner_id, created_at) values ('text', ${lit(`${mark} J04 hampir`)}, '${uid}', now() - interval '6 days 12 hours')`); await page.reload({ waitUntil: 'networkidle' }); await page.getByLabel('Cari di riwayat').fill(`${mark} J04`); await card(page, `${mark} J04`).getByText(/Terhapus otomatis dalam 1 hari/).waitFor({ timeout: 15000 }); await page.getByLabel('Hapus pencarian').click(); } },
  { id: 'J05', area: 'Kedaluwarsa', title: 'Purge menghapus drop kedaluwarsa yang tidak disematkan saja', expected: 'Drop 8 hari terhapus; drop tersemat tetap',
    run: async ({ mark, uid }) => {
      await sql(`update public.drops set created_at = now() - interval '8 days' where content = ${lit(`${mark} J04 hampir`)}`);
      const foreign = (await q1(`select count(*)::int n from public.drops where owner_id = '${uid}' and not pinned and created_at < now() - interval '7 days' and coalesce(content,'') not like 'UJI OTOMATIS%' and coalesce(file_name,'') not like 'uji-otomatis%'`)).n;
      if (foreign > 0) return 'dilewati aman: ada drop asli > 7 hari yang tidak disematkan';
      const pinnedBefore = (await q1('select count(*)::int n from public.drops where pinned')).n;
      const r = spawnSync('node', ['scripts/purge-expired.cjs'], { cwd: ROOT, encoding: 'utf8' }); ok(r.status === 0, r.stderr.slice(0, 200));
      ok((await q1(`select count(*)::int n from public.drops where content = ${lit(`${mark} J04 hampir`)}`)).n === 0, 'tidak terhapus');
      ok((await q1('select count(*)::int n from public.drops where pinned')).n === pinnedBefore, 'drop tersemat ikut terhapus');
      return r.stdout.trim().split('\n').pop();
    } },
  { id: 'J06', area: 'Kedaluwarsa', title: 'Purge harian berjalan otomatis setelah backup (GitHub Actions)', expected: 'Run "Purge Expired Drops" sukses setelah backup terjadwal', manual: 'Dicek esok hari di tab Actions (run 02.30 WIB)' },

  // K. Tampilan & tema
  { id: 'K01', area: 'Tampilan', title: 'Tema awal mengikuti OS; tombol tema mengganti & tersimpan', expected: 'data-theme berganti & bertahan setelah reload',
    run: async ({ page, m }) => {
      ok(await page.evaluate(() => document.documentElement.dataset.theme) === m.theme, 'tema awal');
      await page.getByRole('button', { name: /Mode (terang|gelap)/ }).click(); const t = await page.evaluate(() => document.documentElement.dataset.theme); ok(t !== m.theme, 'tidak berganti');
      await page.reload({ waitUntil: 'networkidle' }); ok(await page.evaluate(() => document.documentElement.dataset.theme) === t, 'tidak tersimpan');
      await page.getByRole('button', { name: /Mode (terang|gelap)/ }).click(); await page.waitForTimeout(200);
    } },
  { id: 'K02', area: 'Tampilan', title: 'Aksesibilitas WCAG 2.1 AA (axe) — aplikasi', expected: '0 pelanggaran',
    run: async ({ page }) => { const v = await axe(page); ok(v.length === 0, v.join(', ')); } },
  { id: 'K03', area: 'Tampilan', title: 'Aksesibilitas — menu ⋯, dialog edit & pengaturan', expected: '0 pelanggaran',
    run: async ({ page, mark }) => {
      const c = card(page, `${mark} B01`); await c.getByRole('button', { name: 'Aksi lain' }).click(); await page.getByRole('menu').waitFor(); let v = await axe(page); ok(v.length === 0, `menu: ${v}`); await page.keyboard.press('Escape');
      await menu(page, c, 'Edit'); await page.locator('dialog[open]').waitFor(); v = await axe(page); await page.keyboard.press('Escape'); ok(v.length === 0, `edit: ${v}`);
      await page.getByRole('button', { name: 'Pengaturan' }).click(); await page.locator('dialog[open]').waitFor(); v = await axe(page); await page.keyboard.press('Escape'); ok(v.length === 0, `pengaturan: ${v}`);
    } },
  { id: 'K04', area: 'Tampilan', title: 'Tanpa scroll horizontal, elemen keluar layar, atau target sentuh < 24px', expected: '0 temuan DOM',
    run: async ({ page }) => { const d = await page.evaluate(domAudit); ok(d.length === 0, d.join('; ')); } },
  { id: 'K05', area: 'Tampilan', title: 'Menu ⋯ dapat dioperasikan dengan keyboard (panah, Esc)', expected: 'Fokus berpindah, Esc menutup & fokus kembali',
    run: async ({ page, mark }) => { const btn = card(page, `${mark} B01`).getByRole('button', { name: 'Aksi lain' }); await btn.click(); await page.keyboard.press('ArrowDown'); ok(await page.evaluate(() => document.activeElement?.textContent) === 'Edit', 'panah'); await page.keyboard.press('Escape'); ok(await page.getByRole('menu').count() === 0 && await btn.evaluate((b) => b === document.activeElement), 'Esc/fokus'); } },
  { id: 'K06', area: 'Tampilan', title: 'Dialog tampil sebagai lembar bawah di ponsel / tengah di layar lebar', expected: 'Posisi sesuai perangkat',
    run: async ({ page, m }) => { await page.getByRole('button', { name: 'Pengaturan' }).click(); const d = page.locator('dialog[open]'); await d.waitFor(); const b = await d.boundingBox(); const vh = page.viewportSize().height; await page.keyboard.press('Escape'); if (m.mobile) ok(Math.abs(b.y + b.height - vh) < 3, `bawah=${b.y + b.height} vh=${vh}`); else ok(b.y > 20 && b.y + b.height < vh - 20, 'tidak di tengah'); } },
  { id: 'K07', area: 'Tampilan', title: 'Laptop kantor (jaringan & browser kantor)', expected: 'Bisa dibuka & dipakai', manual: 'Uji di laptop kantor (MDM bisa memblokir *.netlify.app)' },

  // L. Lain-lain
  { id: 'L01', area: 'Lain-lain', title: 'Halaman tidak diindeks mesin pencari', expected: 'meta robots noindex',
    run: async ({ page }) => { ok((await page.locator('meta[name="robots"]').getAttribute('content')).includes('noindex'), 'tanpa noindex'); } },
  { id: 'L02', area: 'Lain-lain', title: 'Install sebagai aplikasi (PWA) / offline', expected: '—', na: 'Fitur PWA belum ada di QuickDrop' },
  { id: 'L03', area: 'Lain-lain', title: 'Tanpa error JavaScript selama seluruh uji', expected: '0 pageerror',
    run: async ({ errors }) => { ok(errors.length === 0, errors.slice(0, 3).join(' | ')); } },
  { id: 'L04', area: 'Keamanan', title: 'Tanpa pelanggaran Content-Security-Policy selama seluruh uji', expected: '0 pesan CSP di console',
    run: async ({ csp }) => { ok(csp.length === 0, csp.slice(0, 3).join(' | ')); return 'CSP aktif, 0 pelanggaran'; } }
];

// ---------------------------------------------------------------- runner
async function counts() {
  return q1("select (select count(*) from public.drops)::int drops, (select count(*) from storage.objects where bucket_id='drop-files')::int files, (select count(*) from public.drops where pinned)::int pinned");
}

let START_PINNED = -1;

async function main() {
  const start = await counts();
  START_PINNED = (await q1("select count(*)::int n from public.drops where pinned and coalesce(content,'') not like 'UJI OTOMATIS%' and coalesce(file_name,'') not like 'uji-otomatis-%'")).n;
  const owner = await ownerToken();
  const settingsRow = await sql(`select retention_days from public.user_settings where owner_id = '${owner.uid}'`);
  const origRetention = settingsRow.length ? { exists: true, days: settingsRow[0].retention_days } : { exists: false };
  console.log(`Mulai: ${start.drops} drop (${start.pinned} tersemat), ${start.files} berkas — ${BASE_URL}\n`);

  const H = { apikey: ANON, Authorization: `Bearer ${owner.token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  const api = {
    insert: (content) => fetch(`${SUPA}/rest/v1/drops`, { method: 'POST', headers: H, body: JSON.stringify({ type: 'text', content, device: 'Android · Chrome' }) }),
    update: (from, to) => fetch(`${SUPA}/rest/v1/drops?content=eq.${encodeURIComponent(from)}`, { method: 'PATCH', headers: H, body: JSON.stringify({ content: to }) }),
    remove: (content) => fetch(`${SUPA}/rest/v1/drops?content=eq.${encodeURIComponent(content)}`, { method: 'DELETE', headers: H })
  };

  const browser = await engine.launch({ headless: !process.env.HEADED, slowMo: process.env.HEADED ? 150 : 0 });
console.log(`browser: ${browserLabel}`);
  const results = [];
  try {
    for (const m of MATRICES.filter((x) => !MATRIX || x.key === MATRIX)) {
      const mark = `UJI OTOMATIS ${m.key} ${new Date().toISOString().slice(11, 19)}`;
      const ctx = await browser.newContext({ ...device(m.opts), colorScheme: m.theme, permissions: perms(['clipboard-read', 'clipboard-write']) });
      await ctx.addInitScript((t) => { if (!sessionStorage.getItem('qd_init')) { localStorage.removeItem('qd_theme_choice'); sessionStorage.setItem('qd_init', '1'); } }, m.theme);
      const page = await ctx.newPage();
      const errors = [];
      const csp = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let current = '-';
      page.on('console', (msg) => { if (!auditing && /Content Security Policy/i.test(msg.text())) csp.push(`[${current}] ${msg.text().slice(0, 160)}`); });
      const extra = [];
      const fresh = async () => { const c = await browser.newContext({ ...device(m.opts), colorScheme: m.theme }); extra.push(c); return c.newPage(); };
      const st = {};
      await login(page);
      console.log(`== ${m.name}`);
      let pass = 0, fail = 0;
      for (const c of CASES) {
        if (ONLY && !ONLY.has(c.id)) continue;
        const row = { matrix: m.name, id: c.id, area: c.area, title: c.title, expected: c.expected };
        current = c.id;
        if (c.manual) Object.assign(row, { status: 'Manual', note: c.manual });
        else if (c.na) Object.assign(row, { status: 'N/A', note: c.na });
        else {
          const t0 = Date.now();
          try {
            const note = await Promise.race([c.run({ page, ctx, m, mark, st, api, uid: owner.uid, fresh, errors, csp }), sleep(90_000).then(() => { throw new Error('timeout 90 dtk'); })]);
            Object.assign(row, { status: 'PASS', note: note || c.note || '' });
            pass++;
          } catch (err) {
            const shot = `${OUT}${m.key}-${c.id}.png`;
            await safeScreenshot(page, shot);
            Object.assign(row, { status: 'FAIL', note: err.message.split('\n')[0].slice(0, 300), screenshot: shot });
            fail++;
            await page.keyboard.press('Escape').catch(() => {});
            await page.goto(BASE_URL, { waitUntil: 'networkidle' }).catch(() => {});
            await login(page).catch(() => {});
          }
          row.ms = Date.now() - t0;
        }
        results.push(row);
        console.log(`  ${row.status === 'PASS' ? '✓' : row.status === 'FAIL' ? '✗' : '·'} ${c.id} ${c.title}${row.status === 'PASS' ? '' : ` — ${row.status}: ${row.note}`}`);
      }
      console.log(`  ${pass} PASS, ${fail} FAIL\n`);
      for (const c of extra) await c.close();
      await ctx.close();
      await sql(`delete from public.drops where content like ${lit(`${mark}%`)}`);
    }
  } finally {
    await browser.close();
    // Bersihkan semua sisa uji (baris + berkas) & kembalikan pengaturan
    const leftovers = await sql("select id, file_path from public.drops where content like 'UJI OTOMATIS%' or file_name like 'uji-otomatis%'");
    const paths = leftovers.map((r) => r.file_path).filter(Boolean);
    if (paths.length) await fetch(`${SUPA}/storage/v1/object/drop-files`, { method: 'DELETE', headers: { apikey: ANON, Authorization: `Bearer ${owner.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
    await sql("delete from public.drops where content like 'UJI OTOMATIS%' or file_name like 'uji-otomatis%'");
    if (origRetention.exists) await sql(`update public.user_settings set retention_days = ${origRetention.days ?? 'null'} where owner_id = '${owner.uid}'`);
    else await sql(`delete from public.user_settings where owner_id = '${owner.uid}'`);
  }

  const end = await counts();
  const same = end.drops === start.drops && end.files === start.files && end.pinned === start.pinned;
  const outFile = `${OUT}results${MATRIX ? `-${MATRIX}` : ''}.json`;
  writeFileSync(outFile, JSON.stringify({ baseUrl: BASE_URL, finishedAt: new Date().toISOString(), start, end, results }, null, 2));
  const tally = results.reduce((t, r) => ((t[r.status] = (t[r.status] || 0) + 1), t), {});
  console.log(`Total: ${JSON.stringify(tally)} · data ${same ? 'kembali seperti semula' : `BERUBAH (awal ${JSON.stringify(start)} → akhir ${JSON.stringify(end)})`}`);
  console.log(`Hasil: ${outFile}`);
  process.exit(tally.FAIL || !same ? 1 : 0);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
