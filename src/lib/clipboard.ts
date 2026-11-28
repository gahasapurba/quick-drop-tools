export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback untuk browser/konteks tanpa Clipboard API (mis. http non-localhost)
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('Clipboard tidak tersedia');
  }
}

function toPngBlob(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('Konversi PNG gagal'))), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca'));
    };
    img.src = url;
  });
}

/**
 * Salin gambar ke clipboard OS (siap Cmd+V). ClipboardItem menerima Promise agar Safari
 * tetap menganggapnya bagian dari klik meski gambar masih diunduh. Gambar selalu di-encode
 * ulang lewat canvas: hasilnya PNG valid apa pun format aslinya (JPEG/HEIC/PNG tak standar —
 * decoder clipboard Chrome menolak PNG yang CRC-nya rusak) dan metadata (EXIF/lokasi) terbuang.
 */
export async function copyImage(loadBlob: () => Promise<Blob>): Promise<void> {
  const png = loadBlob().then(toPngBlob);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** Simpan blob sebagai berkas (tanpa popup — aman untuk Safari iOS). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
