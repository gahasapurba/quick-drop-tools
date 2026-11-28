export type TextPart = { type: 'text'; value: string } | { type: 'link'; value: string; href: string };

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const TRAILING_CHARS = ').,;:!?]\'"';

/** Buang tanda baca di ujung URL; ')' dipertahankan bila memasangkan '(' di dalam URL. */
function trimUrl(raw: string): string {
  let url = raw;
  while (url && TRAILING_CHARS.includes(url[url.length - 1])) {
    const last = url[url.length - 1];
    if (last === ')' && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) break;
    url = url.slice(0, -1);
  }
  return url;
}

/** Pecah teks menjadi bagian biasa & tautan http(s). Tanda baca di ujung tidak ikut tautan. */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const url = trimUrl(match[0]);
    const start = match.index!;
    if (start > last) parts.push({ type: 'text', value: text.slice(last, start) });
    parts.push({ type: 'link', value: url, href: url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });
  return parts;
}

export type FileKind = 'pdf' | 'image' | 'video' | 'audio' | 'archive' | 'sheet' | 'doc' | 'code' | 'other';

const KINDS: Record<Exclude<FileKind, 'other'>, string[]> = {
  pdf: ['pdf'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'svg', 'avif', 'bmp'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'],
  audio: ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz'],
  sheet: ['xls', 'xlsx', 'csv', 'numbers', 'ods'],
  doc: ['doc', 'docx', 'ppt', 'pptx', 'key', 'pages', 'txt', 'rtf', 'md', 'odt'],
  code: ['js', 'ts', 'tsx', 'jsx', 'json', 'html', 'css', 'sql', 'py', 'java', 'sh', 'yml', 'yaml', 'xml']
};

export function fileExtension(name: string | null | undefined): string {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function fileKind(name: string | null | undefined): FileKind {
  const ext = fileExtension(name);
  for (const [kind, exts] of Object.entries(KINDS)) if (exts.includes(ext)) return kind as FileKind;
  return 'other';
}

/** Bagi item ke n kolom bergiliran: urutan baca kiri→kanan, atas→bawah tetap kronologis. */
export function distributeColumns<T>(items: T[], columns: number): T[][] {
  const n = Math.max(1, Math.floor(columns));
  const out: T[][] = Array.from({ length: n }, () => []);
  items.forEach((item, i) => out[i % n].push(item));
  return out;
}

/** Jumlah kolom grid menurut lebar wadah (px). */
export function columnsForWidth(width: number): number {
  if (width >= 900) return 3;
  if (width >= 380) return 2;
  return 1;
}

/** Label perangkat pengirim dari user agent, mis. "iPhone · Safari", "Mac · Chrome". */
export function deviceLabel(ua: string, maxTouchPoints = 0): string {
  let platform = 'Perangkat';
  if (/iPhone/.test(ua)) platform = 'iPhone';
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) platform = 'iPad';
  else if (/Android/.test(ua)) platform = 'Android';
  else if (/Macintosh|Mac OS X/.test(ua)) platform = 'Mac';
  else if (/Windows/.test(ua)) platform = 'Windows';
  else if (/CrOS/.test(ua)) platform = 'ChromeOS';
  else if (/Linux/.test(ua)) platform = 'Linux';

  let browser = '';
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/.test(ua)) browser = 'Samsung Internet';
  else if (/FxiOS|Firefox\//.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  return browser ? `${platform} · ${browser}` : platform;
}

export const RETENTION_OPTIONS: Array<{ days: number | null; label: string }> = [
  { days: 7, label: '7 hari' },
  { days: 30, label: '30 hari' },
  { days: 90, label: '90 hari' },
  { days: null, label: 'Tidak pernah' }
];

/** Sisa hari sebelum drop terhapus otomatis (dibulatkan ke atas); null = tidak akan terhapus. */
export function daysUntilExpiry(createdAt: string, pinned: boolean, retentionDays: number | null, now = Date.now()): number | null {
  if (pinned || retentionDays === null) return null;
  const expiresAt = new Date(createdAt).getTime() + retentionDays * 86_400_000;
  return Math.max(0, Math.ceil((expiresAt - now) / 86_400_000));
}
