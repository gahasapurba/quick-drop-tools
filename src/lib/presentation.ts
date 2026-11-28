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
