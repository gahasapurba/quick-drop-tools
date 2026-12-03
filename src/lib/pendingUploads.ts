/**
 * Antrean unggahan yang belum selesai, disimpan di localStorage. Objek File tidak bisa bertahan
 * saat halaman dimuat ulang (mis. Safari iOS menutup tab karena memori), jadi yang disimpan hanya
 * identitasnya; setelah reload pengguna diminta memilih ulang berkas yang sama, dan unggahan TUS
 * dilanjutkan dari posisi terakhir.
 */
export interface PendingFile {
  name: string;
  size: number;
  lastModified: number;
}

const KEY = 'qd_pending_uploads';

export const pendingKey = (f: PendingFile) => `${f.name}|${f.size}|${f.lastModified}`;
export const toPending = (f: Pick<File, 'name' | 'size' | 'lastModified'>): PendingFile => ({ name: f.name, size: f.size, lastModified: f.lastModified });

export function readPending(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): PendingFile[] {
  try {
    const raw = storage?.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((f) => f && typeof f.name === 'string' && typeof f.size === 'number') : [];
  } catch {
    return [];
  }
}

export function writePending(list: PendingFile[], storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = safeStorage()): void {
  try {
    if (list.length) storage?.setItem(KEY, JSON.stringify(list));
    else storage?.removeItem(KEY);
  } catch {
    /* storage diblokir: abaikan */
  }
}

/** Hapus satu berkas dari antrean (setelah berhasil). */
export function withoutPending(list: PendingFile[], file: PendingFile): PendingFile[] {
  const k = pendingKey(file);
  return list.filter((f) => pendingKey(f) !== k);
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
