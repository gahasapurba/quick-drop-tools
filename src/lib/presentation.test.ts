import { describe, expect, it } from 'vitest';
import { columnsForWidth, distributeColumns, fileExtension, fileKind, linkify } from './presentation';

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
