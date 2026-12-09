// Audit visual & aksesibilitas QuickDrop: 4 matriks (Web/Mobile × Terang/Gelap) + layar login.
//
//   npm run build && npm start &          # atau BASE_URL=https://quick-drop-gahasa.netlify.app
//   node e2e/visual.mjs                    # HEADED=1 untuk melihat browser
//
// Membuat contoh drop bertanda "UJI OTOMATIS" (teks + tautan, teks panjang, gambar, PDF) lewat API
// sebagai pemilik, mengambil tangkapan layar ke e2e/out/, menjalankan axe-core (WCAG 2.1 AA) dan
// cek DOM (scroll horizontal, elemen keluar layar, teks terpotong, target sentuh < 24px), lalu
// menghapus contoh drop itu. Isi drop asli diburamkan di tangkapan layar.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { browserLabel, device, engine, perms } from './browser.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const BASE_URL = process.env.BASE_URL || 'http://localhost:3333';
const SUPA = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const MATRICES = [
  { name: 'web-light', theme: 'light', opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'web-dark', theme: 'dark', opts: { viewport: { width: 1366, height: 900 } } },
  // iPhone 17 Pro Max (perangkat pemilik)
  { name: 'mobile-light', theme: 'light', opts: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  { name: 'mobile-dark', theme: 'dark', opts: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
];

// ---------- Contoh drop lewat API (sebagai pemilik) ----------
async function ownerSession() {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.QD_OWNER_EMAIL, password: env.QD_OWNER_PASSWORD })
  });
  if (!res.ok) throw new Error(`Login API gagal: HTTP ${res.status}`);
  const j = await res.json();
  return { token: j.access_token, uid: j.user.id };
}

function pngBytes() {
  // PNG 2×2 berwarna (cukup untuk kartu gambar; diregangkan)
  return Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAxMDAAAAeBAEB3RfwVwAAAABJRU5ErkJggg==', 'base64');
}

const uploaded = []; // path storage yang sudah diunggah (dibersihkan walau langkah lain gagal)

/** Gambar contoh realistis (screenshot palsu) dirender lewat browser. */
async function sampleImage() {
  const b = await engine.launch();
  const p = await b.newPage({ viewport: { width: 640, height: 400 } });
  await p.setContent(`<body style="margin:0;font-family:sans-serif;background:#f4f6fb">
    <div style="height:40px;background:#e3e8f2;display:flex;gap:8px;align-items:center;padding:0 14px">
      <i style="width:12px;height:12px;border-radius:50%;background:#ff5f57"></i><i style="width:12px;height:12px;border-radius:50%;background:#febc2e"></i><i style="width:12px;height:12px;border-radius:50%;background:#28c840"></i></div>
    <h1 style="margin:28px 40px 6px;font-size:22px;color:#1f2a44">Dashboard penjualan</h1>
    <div style="display:flex;align-items:flex-end;gap:26px;height:240px;margin:0 60px">${[90,140,110,180,160,220,200].map((h) => `<div style="width:44px;height:${h}px;border-radius:8px;background:#3b82f6"></div>`).join('')}</div></body>`);
  const buf = await p.screenshot();
  await b.close();
  return buf;
}

async function seed({ token, uid }) {
  const h = { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  const stamp = Date.now();
  const files = [
    { name: `uji-otomatis-${stamp}.png`, type: 'image', mime: 'image/png', body: await sampleImage() },
    { name: `uji-otomatis-Laporan_Keuangan_Q4_${stamp}.pdf`, type: 'file', mime: 'application/pdf', body: Buffer.from('%PDF-1.4\n% UJI OTOMATIS\n') }
  ];
  const rows = [
    { type: 'text', content: 'UJI OTOMATIS — Link rapat sprint review: https://meet.google.com/abc-defg-hij, mulai 14.00 WIB', device: 'Mac · Chrome' },
    { type: 'text', content: 'UJI OTOMATIS — catatan yang disematkan', pinned: true, device: 'iPhone · Safari' },
    { type: 'text', content: `UJI OTOMATIS — catatan panjang\n${'Baris catatan yang cukup panjang untuk menguji pemotongan teks dan tombol tampilkan semua. '.repeat(14)}` },
    { type: 'text', content: 'UJI OTOMATIS npm run build && npm run test:e2e' }
  ];
  for (const f of files) {
    const path = `${uid}/${stamp}_${f.type}.${f.name.split('.').pop()}`;
    const up = await fetch(`${SUPA}/storage/v1/object/drop-files/${path}`, {
      method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': f.mime }, body: f.body
    });
    if (!up.ok) throw new Error(`Unggah contoh gagal: HTTP ${up.status}`);
    uploaded.push(path);
    rows.push({ type: f.type, file_path: path, file_name: f.name, file_size: f.type === 'image' ? 1_258_291 : 2_516_582, content: '' });
  }
  // PostgREST: semua baris dalam satu insert wajib punya kunci yang sama
  const full = rows.map((r) => ({ type: r.type, content: r.content ?? '', file_path: r.file_path ?? null, file_name: r.file_name ?? null, file_size: r.file_size ?? null, pinned: r.pinned ?? false, device: r.device ?? 'iPhone · Safari' }));
  const res = await fetch(`${SUPA}/rest/v1/drops`, { method: 'POST', headers: h, body: JSON.stringify(full) });
  if (!res.ok) throw new Error(`Simpan contoh gagal: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

async function cleanup({ token }, created) {
  const h = { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const ids = created.map((r) => r.id);
  if (ids.length) await fetch(`${SUPA}/rest/v1/drops?id=in.(${ids.join(',')})`, { method: 'DELETE', headers: h });
  const paths = [...new Set([...uploaded, ...created.map((r) => r.file_path).filter(Boolean)])];
  if (paths.length) await fetch(`${SUPA}/storage/v1/object/drop-files`, { method: 'DELETE', headers: h, body: JSON.stringify({ prefixes: paths }) });
}

// ---------- Cek DOM ----------
function domAudit() {
  const issues = [];
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) issues.push(`scroll horizontal (${document.documentElement.scrollWidth}px > ${vw}px)`);
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    // Kosong atau teks khusus pembaca layar (sr-only: 1×1px, clip)
    if (r.width <= 1 || r.height <= 1) continue;
    if (r.right > vw + 1 || r.left < -1) {
      if (!el.closest('[aria-label="Lampiran"], [role="group"]')) issues.push(`keluar layar: <${el.tagName.toLowerCase()} ${el.className?.toString().slice(0, 40)}>`);
    }
    if ((el.matches('button, a[href], input, textarea')) && (r.width < 24 || r.height < 24) && !el.matches('a[href]')) {
      issues.push(`target sentuh kecil ${Math.round(r.width)}×${Math.round(r.height)}: ${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30)}`);
    }
    // Teks satu baris terpotong tanpa ellipsis/tooltip
    if (cs.overflow === 'hidden' && cs.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && !el.title) {
      issues.push(`teks terpotong: ${el.textContent.trim().slice(0, 40)}`);
    }
  }
  return [...new Set(issues)];
}

async function axe(page) {
  // evaluate, not addScriptTag: the strict CSP (script-src 'self') blocks injected inline scripts.
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  });
}

// Buramkan isi drop asli (bukan contoh UJI OTOMATIS) & email akun
const BLUR = `
  [data-testid="drop-card"]:not([data-sample]) > :not(footer) { filter: blur(7px); }
  [data-testid="account-email"] { filter: blur(4px); }
`;
async function markSamples(page) {
  await page.evaluate(() => {
    for (const card of document.querySelectorAll('[data-testid="drop-card"]')) {
      if (card.textContent.includes('UJI OTOMATIS') || (card.getAttribute('aria-label') || '').includes('uji-otomatis')) card.dataset.sample = '1';
    }
  });
}

const session = await ownerSession();
let created = [];
let browser;
let failures = 0;
try {
  created = await seed(session);
  browser = await engine.launch({ headless: !process.env.HEADED });
  console.log(`browser: ${browserLabel}`);
  for (const m of MATRICES) {
    const ctx = await browser.newContext({ ...device(m.opts), colorScheme: m.theme });
    await ctx.addInitScript((t) => localStorage.setItem('qd_theme_choice', t), m.theme);
    const page = await ctx.newPage();
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('#loginEmail');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${OUT}${m.name}-login.png` });
    const loginAxe = await axe(page);

    await page.fill('#loginEmail', env.QD_OWNER_EMAIL);
    await page.fill('#loginPassword', env.QD_OWNER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForSelector('[data-testid="drop-card"]');
    await page.waitForFunction(() => [...document.querySelectorAll('img')].every((i) => i.complete), null, { timeout: 15000 });
    await page.waitForTimeout(800);
    await markSamples(page);
    // Constructable stylesheet: the strict CSP (style-src 'self') blocks an injected <style>.
    await page.evaluate((css) => { const sh = new CSSStyleSheet(); sh.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; }, BLUR);
    await page.screenshot({ path: `${OUT}${m.name}-app.png`, fullPage: true });
    const appAxe = await axe(page);
    const dom = await page.evaluate(domAudit);

    // Menu ⋯, dialog edit, dialog pengaturan
    const sample = page.locator('[data-testid="drop-card"][data-sample]', { hasText: 'Link rapat' });
    await sample.getByRole('button', { name: 'Aksi lain' }).click();
    await page.getByRole('menu').waitFor();
    await page.waitForTimeout(300);
    if (!(await page.getByRole('menu').isVisible())) throw new Error(`${m.name}: menu ⋯ menutup sendiri`);
    await page.screenshot({ path: `${OUT}${m.name}-menu.png` });
    const menuAxe = await axe(page);
    // axe men-scroll halaman → menu menutup sendiri (sengaja); buka lagi
    if (!(await page.getByRole('menu').count())) await sample.getByRole('button', { name: 'Aksi lain' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.locator('dialog[open]').waitFor();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}${m.name}-edit.png` });
    const editAxe = await axe(page);
    const editDom = await page.evaluate(domAudit);
    await page.getByRole('button', { name: 'Batal' }).click();
    await page.getByRole('button', { name: 'Pengaturan' }).click();
    await page.locator('dialog[open]').waitFor();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}${m.name}-settings.png` });
    const settingsAxe = await axe(page);
    const settingsDom = await page.evaluate(domAudit);
    await page.getByRole('button', { name: 'Selesai' }).click();

    // Lampiran di kotak kirim (pratinjau)
    await page.setInputFiles('[data-testid="file-input"]', [{ name: 'contoh-foto-lampiran.png', mimeType: 'image/png', buffer: pngBytes() }, { name: 'Dokumen dengan nama yang sangat panjang sekali.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }]);
    await page.screenshot({ path: `${OUT}${m.name}-composer.png` });
    const composerDom = await page.evaluate(domAudit);

    const problems = [
      ...loginAxe.map((v) => `login axe ${v}`),
      ...appAxe.map((v) => `axe ${v}`),
      ...menuAxe.map((v) => `menu axe ${v}`),
      ...editAxe.map((v) => `edit axe ${v}`),
      ...settingsAxe.map((v) => `pengaturan axe ${v}`),
      ...dom,
      ...editDom.map((d) => `edit ${d}`),
      ...settingsDom.map((d) => `pengaturan ${d}`),
      ...composerDom.map((d) => `composer ${d}`)
    ];
    failures += problems.length;
    console.log(`\n${problems.length ? '✗' : '✓'} ${m.name}: ${problems.length} temuan`);
    problems.forEach((p) => console.log(`   - ${p}`));
    await ctx.close();
  }
} finally {
  await browser?.close();
  await cleanup(session, created);
}
console.log(`\nTangkapan layar: ${OUT}\n${failures ? `${failures} temuan` : 'Semua matriks bersih'}`);
process.exit(failures ? 1 : 0);
