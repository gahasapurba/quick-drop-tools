import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { normalizeRow } = require('./restore-db.cjs');

describe('restore: backup lama dengan kolom yang sudah dihapus', () => {
  it('drops.file_url dibuang; URL publik lama dipetakan ke file_path', () => {
    expect(normalizeRow('drops', { id: '1', file_url: null, file_path: 'u/a.png' })).toEqual({ id: '1', file_path: 'u/a.png' });
    expect(normalizeRow('drops', { id: '2', file_path: null, file_url: 'https://p.supabase.co/storage/v1/object/public/drop-files/uploads/a%20b.png?t=1' }))
      .toEqual({ id: '2', file_path: 'uploads/a b.png' });
  });
  it('user_settings.updated_at dibuang', () => {
    expect(normalizeRow('user_settings', { owner_id: 'o', retention_days: 7, updated_at: '2026-11-28' })).toEqual({ owner_id: 'o', retention_days: 7 });
  });
  it('baris tidak diubah di tempat (salinan)', () => {
    const row = { id: '3', file_url: null };
    normalizeRow('drops', row);
    expect(row).toEqual({ id: '3', file_url: null });
  });
});
