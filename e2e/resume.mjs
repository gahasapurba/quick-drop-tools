// Uji unggahan besar resumable (TUS): berkas 20 MB diunggah per potongan 6 MB dengan koneksi
// diperlambat, halaman dimuat ulang di tengah unggahan, lalu berkas yang sama dipilih ulang dan
// unggahan harus MELANJUTKAN (offset > 0), bukan mulai dari nol.
//
//   npm run build && npm start &
//   node e2e/resume.mjs            # BASE_URL=https://quick-drop-gahasa.netlify.app untuk produksi
//
// Bekerja pada database produksi: hanya membuat & menghapus berkas bernama "uji-otomatis-resume-*",
// dan membandingkan jumlah baris/berkas sebelum & sesudah.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { browserLabel, device, engine, perms } from './browser.mjs';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const BASE_URL = process.env.BASE_URL || 'http://localhost:3333';
const PROJECT = env.VITE_SUPABASE_URL.match(/https:\/\/([^.]+)\./)[1];
const SIZE = 20 * 1024 * 1024;
const NAME = `uji-otomatis-resume-${Date.now()}.bin`;
const dir = mkdtempSync(path.join(tmpdir(), 'qd-resume-'));
const FILE = path.join(dir, NAME);
writeFileSync(FILE, Buffer.alloc(SIZE, 7));

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SUPABASE_MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query })
  });
  if (!res.ok) throw new Error(`SQL HTTP ${res.status}`);
  return res.json();
}
const counts = async () => (await sql(
  "select (select count(*) from public.drops)::int drops, (select count(*) from storage.objects where bucket_id='drop-files')::int files"
))[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const before = await counts();
console.log(`Mulai: ${before.drops} drop, ${before.files} berkas — ${BASE_URL}`);
const browser = await engine.launch({ headless: !process.env.HEADED });
console.log(`browser: ${browserLabel}`);
const errors = [];
let abortedByReload = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  // Chromium: real upload throttling over CDP. WebKit has no CDP: each 6 MB PATCH is held back instead,
  // so the reload still lands in the middle of the upload (≈ the same pace as 1.5 MB/s).
  let throttle;
  if (engine.name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    throttle = (bps) => cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: bps });
  } else {
    let holdMs = 0;
    await page.context().route('**/upload/resumable/**', async (route) => {
      if (route.request().method() === 'PATCH' && holdMs) await sleep(holdMs);
      await route.fallback();
    });
    throttle = async (bps) => { holdMs = bps > 0 ? Math.round((6 * 1024 * 1024 / bps) * 1000) : 0; };
  }

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.fill('#loginEmail', env.QD_OWNER_EMAIL);
  await page.fill('#loginPassword', env.QD_OWNER_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-testid="account-email"]', { timeout: 15000 });

  // 1) Mulai unggah dengan koneksi lambat (~1,5 MB/s)
  const patches = [];
  page.on('response', (r) => {
    if (r.url().includes('/upload/resumable') && r.request().method() === 'PATCH') patches.push(r.status());
  });
  await throttle(1.5 * 1024 * 1024);
  await page.setInputFiles('[data-testid="file-input"]', FILE);
  await page.locator('#sendDropBtn').click();
  await page.waitForFunction(() => document.querySelector('[role="progressbar"]'), null, { timeout: 10000 });
  for (let i = 0; i < 120 && !patches.some((s) => s === 204); i++) await sleep(250);
  check('unggahan berjalan per potongan (PATCH 6 MB berhasil)', patches.some((s) => s === 204), `status ${patches.join(',')}`);
  const label = await page.locator('#sendDropBtn').textContent();
  check('progres persen tampil di tombol', /\d+%/.test(label ?? ''), label ?? '');

  // 2) Muat ulang di tengah unggahan: halaman harus meminta konfirmasi dulu
  let askedBeforeUnload = false;
  page.once('dialog', (d) => { askedBeforeUnload = d.type() === 'beforeunload'; void d.accept(); });
  // WebKit shows the leave-page prompt only after a real user gesture, so a scripted reload never
  // gets one in automation; there the test checks that the handler cancels the unload instead.
  const handlerCancels = await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  await page.evaluate(() => location.reload());
  await page.waitForLoadState('networkidle');
  if (engine.name() === 'webkit') {
    check('reload saat mengunggah meminta konfirmasi (handler beforeunload aktif; dialog WebKit butuh gestur asli)', handlerCancels);
    abortedByReload = true;
  } else check('reload saat mengunggah meminta konfirmasi (beforeunload)', askedBeforeUnload && handlerCancels);
  await throttle(-1);

  // 3) Setelah reload: banner berkas terputus, pilih ulang → lanjut dari offset terakhir
  const banner = page.getByText('Unggahan sebelumnya terputus');
  await banner.waitFor({ timeout: 15000 });
  check('banner "unggahan terputus" menyebut berkasnya', (await page.textContent('body')).includes(NAME));
  let resumeOffset = null;
  page.on('response', (r) => {
    if (resumeOffset === null && r.url().includes('/upload/resumable/') && r.request().method() === 'HEAD') {
      resumeOffset = Number(r.headers()['upload-offset'] ?? -1);
    }
  });
  await page.setInputFiles('[data-testid="file-input"]', FILE);
  check('banner hilang setelah berkas dipilih ulang', !(await banner.isVisible()));
  await page.locator('#sendDropBtn').click();
  const card = page.locator('[data-testid="drop-card"]', { hasText: NAME });
  await card.waitFor({ timeout: 120000 });
  check('unggahan dilanjutkan, bukan dari nol', resumeOffset > 0, `offset ${resumeOffset ? (resumeOffset / 1048576).toFixed(0) : resumeOffset} MB dari 20 MB`);

  const [row] = await sql(`select d.file_size, o.metadata->>'size' as size, d.file_path like d.owner_id || '/%' as own
    from public.drops d join storage.objects o on o.name = d.file_path and o.bucket_id='drop-files' where d.file_name = '${NAME}'`);
  check('berkas tersimpan utuh di folder pemilik', row && Number(row.size) === SIZE && Number(row.file_size) === SIZE && row.own, row ? `${row.size} byte` : 'tidak ada');
  check('berkas besar tampil sebagai kartu berkas (tanpa <img>)', (await card.locator('img').count()) === 0);
  const leftovers = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tus::') || k === 'qd_pending_uploads'));
  check('antrean & sidik jari tus dibersihkan setelah selesai', leftovers.length === 0, leftovers.join(', '));

  // 4) Hapus lewat UI
  await card.getByRole('button', { name: 'Aksi lain' }).click();
  await page.getByRole('menuitem', { name: 'Hapus' }).click();
  for (let i = 0; i < 60; i++) {
    const c = await counts();
    if (c.drops === before.drops && c.files === before.files) break;
    await sleep(500);
  }
} catch (err) {
  check('uji selesai tanpa pengecualian', false, err.message);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  // Pengaman: bersihkan sisa uji bila langkah hapus gagal
  const rest = await sql(`select file_path from public.drops where file_name = '${NAME}'`);
  if (rest.length) {
    await sql(`delete from public.drops where file_name = '${NAME}'`);
    console.log(`(dibersihkan: ${rest.length} baris sisa uji; berkas storage dibersihkan purge harian)`);
  }
}
const after = await counts();
check('jumlah drop & berkas kembali seperti semula', after.drops === before.drops && after.files === before.files, `${after.drops} drop, ${after.files} berkas`);
// WebKit reports the PATCH that the deliberate reload aborted as "… due to access control checks"
// (once); the upload itself is verified above (resumed from the offset, file complete).
const RELOAD_ABORT = /upload\/resumable\/.*access control checks/;
const realErrors = abortedByReload ? errors.filter((e, i, all) => !(RELOAD_ABORT.test(e) && all.findIndex((x) => RELOAD_ABORT.test(x)) === i)) : errors;
check('tanpa error JavaScript', realErrors.length === 0, realErrors.join(' | '));
const ok = results.filter(Boolean).length;
console.log(`\n${ok}/${results.length} lolos`);
process.exit(ok === results.length ? 0 : 1);
