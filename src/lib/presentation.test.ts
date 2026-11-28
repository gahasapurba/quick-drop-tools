import { describe, expect, it } from 'vitest';
import { columnsForWidth, daysUntilExpiry, deviceLabel, distributeColumns, fileExtension, fileKind, linkify } from './presentation';

describe('linkify', () => {
  it('teks tanpa tautan', () => expect(linkify('halo dunia')).toEqual([{ type: 'text', value: 'halo dunia' }]));
  it('tautan di tengah, tanda baca di ujung tidak ikut', () => {
    expect(linkify('Buka https://meet.google.com/abc-defg-hij, mulai 14.00.')).toEqual([
      { type: 'text', value: 'Buka ' },
      { type: 'link', value: 'https://meet.google.com/abc-defg-hij', href: 'https://meet.google.com/abc-defg-hij' },
      { type: 'text', value: ', mulai 14.00.' }
    ]);
  });
  it('kurung milik URL dipertahankan, kurung pembungkus dibuang', () => {
    expect(linkify('lihat https://en.wikipedia.org/wiki/Foo_(bar)')[1]).toMatchObject({ href: 'https://en.wikipedia.org/wiki/Foo_(bar)' });
    expect(linkify('(https://example.com/a)')[1]).toMatchObject({ href: 'https://example.com/a' });
  });
  it('beberapa tautan & baris baru', () => {
    const parts = linkify('a http://x.id\nb https://y.id/p?q=1#h');
    expect(parts.filter((p) => p.type === 'link').map((p) => p.value)).toEqual(['http://x.id', 'https://y.id/p?q=1#h']);
  });
  it('bukan http(s) tidak ditautkan', () => {
    expect(linkify('javascript:alert(1) ftp://x.id').every((p) => p.type === 'text')).toBe(true);
  });
});

describe('fileKind', () => {
  it.each([
    ['Laporan_Q4.PDF', 'pdf'],
    ['IMG_2041.HEIC', 'image'],
    ['video.mov', 'video'],
    ['arsip.tar.gz', 'archive'],
    ['data.xlsx', 'sheet'],
    ['slide.pptx', 'doc'],
    ['script.sh', 'code'],
    ['README', 'other'],
    ['.env', 'other'],
    [null, 'other']
  ])('%s → %s', (name, kind) => expect(fileKind(name as string | null)).toBe(kind));
  it('ekstensi', () => {
    expect(fileExtension('a/b/c.Tar.GZ')).toBe('gz');
    expect(fileExtension('.bashrc')).toBe('');
  });
});

describe('masonry', () => {
  it('membagi bergiliran agar urutan baca tetap', () => {
    expect(distributeColumns([1, 2, 3, 4, 5], 3)).toEqual([[1, 4], [2, 5], [3]]);
    expect(distributeColumns([1, 2], 1)).toEqual([[1, 2]]);
    expect(distributeColumns([], 2)).toEqual([[], []]);
    expect(distributeColumns([1], 0)).toEqual([[1]]);
  });
  it.each([[320, 1], [400, 2], [440, 2], [899, 2], [900, 3], [1180, 3]])('%spx → %s kolom', (w, n) => expect(columnsForWidth(w)).toBe(n));
});

describe('deviceLabel', () => {
  const UA = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1',
    iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
    ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
    macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    android: 'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36',
    linuxFf: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'
  };
  it.each([
    [UA.iphone, 0, 'iPhone · Safari'],
    [UA.iphoneChrome, 5, 'iPhone · Chrome'],
    [UA.ipad, 5, 'iPad · Safari'],
    [UA.ipad, 0, 'Mac · Safari'],
    [UA.macChrome, 0, 'Mac · Chrome'],
    [UA.winEdge, 0, 'Windows · Edge'],
    [UA.android, 5, 'Android · Samsung Internet'],
    [UA.linuxFf, 0, 'Linux · Firefox'],
    ['curl/8.0', 0, 'Perangkat']
  ])('%#', (ua, touch, label) => expect(deviceLabel(ua as string, touch as number)).toBe(label));
  it('panjang label ≤ 80 (constraint database)', () => {
    for (const ua of Object.values(UA)) expect(deviceLabel(ua).length).toBeLessThanOrEqual(80);
  });
});

describe('daysUntilExpiry', () => {
  const now = new Date('2026-12-01T12:00:00Z').getTime();
  const created = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
  it('pin atau "tidak pernah" → null', () => {
    expect(daysUntilExpiry(created(40), true, 30, now)).toBeNull();
    expect(daysUntilExpiry(created(40), false, null, now)).toBeNull();
  });
  it('sisa hari dibulatkan ke atas, minimal 0', () => {
    expect(daysUntilExpiry(created(0), false, 7, now)).toBe(7);
    expect(daysUntilExpiry(created(6.5), false, 7, now)).toBe(1);
    expect(daysUntilExpiry(created(29), false, 30, now)).toBe(1);
    expect(daysUntilExpiry(created(31), false, 30, now)).toBe(0);
  });
});
