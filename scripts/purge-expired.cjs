/**
 * Hapus drop yang kedaluwarsa: tidak di-pin dan lebih tua dari masa simpan pemiliknya
 * (user_settings.retention_days: 7/30/90, NULL = tidak pernah, tanpa baris = 30 hari).
 * Baris dihapus dulu, lalu berkas storage-nya (berkas yatim lebih aman daripada baris yang
 * menunjuk berkas hilang). Dijalankan GitHub Actions setelah backup harian sukses.
 *
 *   node scripts/purge-expired.cjs            # hapus
 *   node scripts/purge-expired.cjs --dry-run  # hanya hitung
 *
 * Log hanya mencetak jumlah (log Actions repo publik bisa dibaca siapa pun).
 */
const fs = require('fs');

const DEFAULT_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;
const BATCH = 100;

/** Drop yang kedaluwarsa per `now`. settings: Map owner_id → retention_days (null = tidak pernah). */
function selectExpired(drops, settings, now = Date.now()) {
  return drops.filter((d) => {
    if (d.pinned) return false;
    const days = settings.has(d.owner_id) ? settings.get(d.owner_id) : DEFAULT_RETENTION_DAYS;
    if (days === null || days === undefined) return false;
    return new Date(d.created_at).getTime() < now - days * DAY_MS;
  });
}

function storagePathOf(d) {
  if (d.file_path) return d.file_path;
  if (d.file_url && d.file_url.includes('/drop-files/')) return decodeURIComponent(d.file_url.split('/drop-files/')[1].split('?')[0]);
  return null;
}

async function fetchAll(admin, pathAndQuery) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const sep = pathAndQuery.includes('?') ? '&' : '?';
    const res = await fetch(`${admin.baseUrl}/rest/v1/${pathAndQuery}${sep}limit=1000&offset=${offset}`, { headers: admin.headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function run() {
  const { resolveSupabaseAdmin } = require('./supabase-admin.cjs');
  const dryRun = process.argv.includes('--dry-run');
  const admin = await resolveSupabaseAdmin();

  const settingsRows = await fetchAll(admin, 'user_settings?select=owner_id,retention_days&order=owner_id');
  const settings = new Map(settingsRows.map((s) => [s.owner_id, s.retention_days]));
  const candidates = await fetchAll(admin, 'drops?select=id,owner_id,pinned,created_at,file_path,file_url&pinned=eq.false&order=id');
  const expired = selectExpired(candidates, settings);
  const paths = expired.map(storagePathOf).filter(Boolean);

  console.log(`=== PURGE DROP KEDALUWARSA ${dryRun ? '(DRY RUN) ' : ''}— project ${admin.projectId} ===`);
  console.log(`Kandidat (tidak di-pin): ${candidates.length} · kedaluwarsa: ${expired.length} · berkas: ${paths.length}`);

  let deletedRows = 0;
  let deletedFiles = 0;
  const problems = [];
  if (!dryRun) {
    for (let i = 0; i < expired.length; i += BATCH) {
      const ids = expired.slice(i, i + BATCH).map((d) => d.id);
      const res = await fetch(`${admin.baseUrl}/rest/v1/drops?id=in.(${ids.join(',')})`, {
        method: 'DELETE', headers: { ...admin.headers, Prefer: 'return=minimal' }
      });
      if (res.ok) deletedRows += ids.length;
      else problems.push(`hapus baris: HTTP ${res.status}`);
    }
    // Berkas hanya dihapus bila barisnya terhapus semua
    if (problems.length === 0) {
      for (let i = 0; i < paths.length; i += BATCH) {
        const batch = paths.slice(i, i + BATCH);
        const res = await fetch(`${admin.baseUrl}/storage/v1/object/drop-files`, {
          method: 'DELETE', headers: { ...admin.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: batch })
        });
        if (res.ok) deletedFiles += batch.length;
        else problems.push(`hapus berkas: HTTP ${res.status}`);
      }
    }
  }

  const summary = `\n## 🧹 Purge drop kedaluwarsa${dryRun ? ' (dry run)' : ''}\n\n- Kandidat (tidak di-pin): **${candidates.length}**\n- Kedaluwarsa: **${expired.length}** (berkas ${paths.length})\n- Terhapus: **${deletedRows}** baris, **${deletedFiles}** berkas\n${problems.length ? `- ❌ ${problems.join('; ')}\n` : ''}`;
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(`Terhapus: ${deletedRows} baris, ${deletedFiles} berkas${problems.length ? ` · masalah: ${problems.join('; ')}` : ''}`);
  if (problems.length) process.exit(1);
}

module.exports = { selectExpired, storagePathOf, DEFAULT_RETENTION_DAYS };

if (require.main === module) {
  run().catch((err) => {
    console.error('[FATAL] Purge gagal:', err.message);
    process.exit(1);
  });
}
