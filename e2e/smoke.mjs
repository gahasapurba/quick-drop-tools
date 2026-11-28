// Uji asap QuickDrop (login pemilik, kirim teks & gambar, signed URL, hapus + batal, sesi, keluar).
//
//   npx playwright install chromium     # sekali (browser uji)
//   npm run build && npm start &         # atau BASE_URL=https://quick-drop-gahasa.netlify.app
//   npm run test:e2e                     # HEADED=1 untuk melihat browser
//   CHECK_RLS=1 node e2e/smoke.mjs # + pastikan anon tidak bisa baca/tulis/hapus
//
// Bekerja pada database produksi: hanya membuat & menghapus drop bertanda "UJI OTOMATIS",
// tidak pernah menekan "Bersihkan Semua", dan membandingkan jumlah baris sebelum/sesudah.
// Kredensial dibaca dari .env (QD_OWNER_EMAIL, QD_OWNER_PASSWORD, VITE_SUPABASE_*, SUPABASE_MGMT_TOKEN).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const BASE_URL = process.env.BASE_URL || 'http://localhost:3333';
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;
const PROJECT = SUPABASE_URL.match(/https:\/\/([^.]+)\./)[1];
const MARK = `UJI OTOMATIS ${new Date().toISOString().slice(11, 19)}`;
const IMG_NAME = `uji-otomatis-${Date.now()}.png`;
// PNG 2×2 merah
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAxMDAAAAeBAEB3RfwVwAAAABJRU5ErkJggg==', 'base64');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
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

async function anonChecks() {
  const h = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' };
  const read = await fetch(`${SUPABASE_URL}/rest/v1/drops?select=id`, { headers: h });
  const rows = read.ok ? await read.json() : null;
  check('anon tidak bisa membaca drop', Array.isArray(rows) ? rows.length === 0 : true, `HTTP ${read.status}, ${rows?.length ?? '-'} baris`);
  const ins = await fetch(`${SUPABASE_URL}/rest/v1/drops`, { method: 'POST', headers: h, body: JSON.stringify({ type: 'text', content: `${MARK} anon` }) });
  check('anon tidak bisa mengirim drop', !ins.ok, `HTTP ${ins.status}`);
  if (ins.ok) await sql(`delete from public.drops where content = '${MARK} anon'`);
  const before = (await counts()).drops;
  const del = await fetch(`${SUPABASE_URL}/rest/v1/drops?id=not.is.null`, { method: 'DELETE', headers: h });
  check('anon tidak bisa menghapus drop', (await counts()).drops === before, `HTTP ${del.status}`);
  const list = await fetch(`${SUPABASE_URL}/storage/v1/object/list/drop-files`, { method: 'POST', headers: h, body: JSON.stringify({ prefix: '', limit: 100 }) });
  const objs = list.ok ? await list.json() : [];
  check('anon tidak bisa melihat daftar berkas', objs.length === 0, `HTTP ${list.status}, ${objs.length} entri`);
  const up = await fetch(`${SUPABASE_URL}/storage/v1/object/drop-files/uploads/${IMG_NAME}`, { method: 'POST', headers: { ...h, 'Content-Type': 'image/png' }, body: PNG });
  check('anon tidak bisa mengunggah berkas', !up.ok, `HTTP ${up.status}`);
  const bucket = (await sql("select public, file_size_limit from storage.buckets where id='drop-files'"))[0];
  check('bucket drop-files privat, batas 50 MB', bucket.public === false && Number(bucket.file_size_limit) === 52428800);
  const signup = await fetch(`${SUPABASE_URL}/auth/v1/signup`, { method: 'POST', headers: h, body: JSON.stringify({ email: `uji-otomatis-${Date.now()}@example.com`, password: 'UjiOtomatis12345' }) });
  check('pendaftaran akun publik ditutup', !signup.ok, `HTTP ${signup.status}`);
}

const browser = await chromium.launch({ headless: !process.env.HEADED });
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

try {
  const start = await counts();
  console.log(`Mulai: ${start.drops} drop, ${start.files} berkas — ${BASE_URL}`);
  if (process.env.CHECK_RLS) await anonChecks();

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="login-screen"]', { timeout: 10000 });
  check('layar login tampil sebelum masuk', await page.locator('#loginEmail').isVisible());
  check('riwayat tidak dimuat sebelum login', await page.locator('[data-testid="drop-card"]').count() === 0);

  await page.fill('#loginEmail', env.QD_OWNER_EMAIL);
  await page.fill('#loginPassword', 'password-salah-12345');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('.login-error')?.textContent.length > 0, null, { timeout: 10000 });
  check('password salah ditolak', (await page.textContent('.login-error')).includes('salah'));

  await page.fill('#loginPassword', env.QD_OWNER_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-testid="login-screen"]', { state: 'detached', timeout: 10000 });
  await page.waitForSelector('[data-testid="account-email"]', { timeout: 10000 });
  check('login pemilik berhasil', (await page.textContent('[data-testid="account-email"]')) === env.QD_OWNER_EMAIL);
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="drop-card"]').length >= n, start.drops, { timeout: 10000 });
  check('riwayat drop pemilik tampil', await page.locator('[data-testid="drop-card"]').count() === start.drops);
  await page.waitForFunction(() => document.querySelector('[data-testid="realtime-status"]')?.textContent.includes('Realtime Terhubung'), null, { timeout: 15000 });

  // Perangkat kedua (konteks browser terpisah = sesi terpisah) untuk uji sinkron realtime
  const context2 = await browser.newContext({ viewport: { width: 440, height: 763 }, isMobile: true, hasTouch: true });
  const page2 = await context2.newPage();
  page2.on('pageerror', (e) => pageErrors.push(`[perangkat 2] ${e.message}`));
  await page2.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page2.fill('#loginEmail', env.QD_OWNER_EMAIL);
  await page2.fill('#loginPassword', env.QD_OWNER_PASSWORD);
  await page2.click('button[type="submit"]');
  await page2.waitForFunction(() => document.querySelector('[data-testid="realtime-status"]')?.textContent.includes('Realtime Terhubung'), null, { timeout: 15000 });

  // Paste global (di luar kolom isian) mengisi kotak teks
  await page.getByRole('heading', { name: 'Riwayat' }).click();
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, MARK);
  check('paste global mengisi kotak teks', (await page.inputValue('#dropText')) === MARK);

  // Kirim teks
  await page.click('#sendDropBtn');
  const textCard = page.locator('[data-testid="drop-card"]', { hasText: MARK });
  await textCard.waitFor({ timeout: 10000 });
  check('kirim teks langsung muncul di riwayat', await textCard.count() === 1 && (await page.inputValue('#dropText')) === '');
  const remoteCard = page2.locator('[data-testid="drop-card"]', { hasText: MARK });
  await remoteCard.waitFor({ timeout: 15000 });
  check('perangkat kedua menerima drop via realtime + notifikasi', await page2.locator('.toast', { hasText: 'Drop baru diterima' }).count() >= 1);
  const textRow = (await sql(`select owner_id is not null owned from public.drops where content = '${MARK}'`))[0];
  check('drop teks tersimpan dengan owner_id', textRow?.owned === true);

  // Kirim gambar
  // Hapus lalu Batal: drop harus kembali dan tetap ada di database
  await textCard.getByRole('button', { name: 'Hapus drop' }).click();
  await textCard.waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await textCard.waitFor({ timeout: 5000 });
  await page.waitForTimeout(6000);
  const stillThere = (await sql(`select count(*)::int n from public.drops where content = '${MARK}'`))[0].n;
  check('Batal mengembalikan drop (tidak terhapus)', await textCard.count() === 1 && stillThere === 1);

  await page.setInputFiles('[data-testid="file-input"]', { name: IMG_NAME, mimeType: 'image/png', buffer: PNG });
  await page.click('#sendDropBtn');
  const img = page.locator(`img[alt="${IMG_NAME}"]`);
  await img.waitFor({ timeout: 15000 });
  await page.waitForFunction((n) => { const i = document.querySelector(`img[alt="${n}"]`); return i && i.complete && i.naturalWidth > 0; }, IMG_NAME, { timeout: 15000 });
  const src = await img.getAttribute('src');
  check('gambar tampil lewat signed URL', src.includes('/object/sign/drop-files/'));
  const imgRow = (await sql(`select file_path, file_url, owner_id::text owner from public.drops where file_name = '${IMG_NAME}'`))[0];
  check('berkas disimpan di folder pemilik', imgRow?.file_path?.startsWith(`${imgRow.owner}/`) && !imgRow.file_url, imgRow?.file_path?.split('/')[0] === imgRow?.owner ? '' : String(imgRow?.file_path));

  const imgCard = page.locator('[data-testid="drop-card"]', { has: img });
  const [download] = await Promise.all([page.waitForEvent('download'), imgCard.getByRole('button', { name: 'Unduh' }).click()]);
  const downloaded = readFileSync(await download.path());
  check('download menyimpan berkas utuh dengan nama asli', download.suggestedFilename() === IMG_NAME && downloaded.equals(PNG));

  const [popup] = await Promise.all([context.waitForEvent('page'), img.click()]);
  check('klik gambar membuka signed URL di tab baru', popup.url().includes('/object/sign/drop-files/'));
  await popup.close();

  // Hapus hanya item uji (kontainer terkecil berisi tepat satu penanda)
  for (const [label, card] of [['teks', textCard], ['gambar', imgCard]]) {
    if (await card.count() !== 1) throw new Error(`Kartu uji ${label} tidak unik — hapus dibatalkan`);
    await card.getByRole('button', { name: 'Hapus drop' }).click();
  }
  await page.waitForTimeout(7000);
  const leftover = (await sql(`select count(*)::int n from public.drops where content = '${MARK}' or file_name = '${IMG_NAME}'`))[0].n;
  const leftFile = imgRow?.file_path ? (await sql(`select count(*)::int n from storage.objects where bucket_id='drop-files' and name = '${imgRow.file_path}'`))[0].n : 0;
  check('hapus drop uji (baris + berkas storage)', leftover === 0 && leftFile === 0, `${leftover} baris, ${leftFile} berkas tersisa`);

  await remoteCard.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  check('hapus di satu perangkat ikut hilang di perangkat kedua', await remoteCard.count() === 0);
  await context2.close();

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  check('sesi tetap tersimpan setelah reload', await page.locator('[data-testid="login-screen"]').count() === 0 && await page.locator('[data-testid="account-email"]').count() === 1);

  await page.click('button[title^="Keluar"]');
  await page.waitForSelector('[data-testid="login-screen"]', { timeout: 10000 });
  check('keluar mengunci & mengosongkan riwayat', await page.locator('[data-testid="drop-card"]').count() === 0);

  const end = await counts();
  check('jumlah drop & berkas kembali seperti semula', end.drops === start.drops && end.files === start.files, `${end.drops} drop, ${end.files} berkas`);
  check('tanpa error JavaScript', pageErrors.length === 0, pageErrors.join(' | '));
} catch (err) {
  check('skenario selesai tanpa pengecualian', false, err.message);
  // Bersihkan sisa uji bila skenario terhenti di tengah
  await sql(`delete from storage.objects where bucket_id='drop-files' and name like '%uji-otomatis%'`).catch(() => {});
  await sql(`delete from public.drops where content like '${MARK}%' or file_name = '${IMG_NAME}'`).catch(() => {});
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} lolos`);
process.exit(failed ? 1 : 0);
