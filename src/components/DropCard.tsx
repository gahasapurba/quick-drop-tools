import { useState } from 'react';
import { copyImage, copyText, saveBlob } from '../lib/clipboard';
import { storagePathOf } from '../lib/dropUtils';
import { formatBytes, formatTime } from '../lib/format';
import { useSignedUrl } from '../lib/queries';
import { downloadBlob, type Drop } from '../lib/supabase';
import { useToast } from './Toasts';

interface Props {
  drop: Drop;
  onDelete: (drop: Drop) => void;
}

const BADGE: Record<string, string> = { text: '📝 Teks', image: '🖼️ Gambar', file: '📁 File' };

export function DropCard({ drop, onDelete }: Props) {
  const { showToast } = useToast();
  const path = storagePathOf(drop);
  const signedUrl = useSignedUrl(drop.type === 'image' ? path : null);
  const [copying, setCopying] = useState(false);

  async function onCopyText() {
    try {
      await copyText(drop.content ?? '');
      showToast('✅ Teks berhasil di-copy ke clipboard!', 'success');
    } catch {
      showToast('Gagal menyalin teks', 'error');
    }
  }

  async function onCopyImage() {
    if (!path) return;
    setCopying(true);
    try {
      await copyImage(() => downloadBlob(path));
      showToast('✨ Gambar berhasil di-copy! Siap di-paste (Cmd+V)', 'success');
    } catch (err) {
      console.error('Copy image:', err);
      showToast('Gunakan klik kanan > Copy Image', 'error');
    } finally {
      setCopying(false);
    }
  }

  async function onDownload() {
    if (!path) return;
    try {
      saveBlob(await downloadBlob(path), drop.file_name || path.split('/').pop() || 'download');
    } catch (err) {
      showToast(`Gagal mengunduh: ${(err as Error).message}`, 'error');
    }
  }

  function onOpenImage() {
    // window.open harus langsung di klik (Safari memblokir popup setelah await)
    if (signedUrl.data) window.open(signedUrl.data, '_blank', 'noopener');
  }

  return (
    <article className="stream-item" id={`drop-${drop.id}`} data-testid="drop-card">
      <div className="item-meta">
        <div className="item-badge">
          <span>{BADGE[drop.type] ?? drop.type}</span> • {formatTime(drop.created_at)}
        </div>
        <div className="item-actions">
          {drop.type === 'text' && (
            <button type="button" className="action-btn" onClick={onCopyText} title="Copy teks ke clipboard">
              📋 <span>Copy Teks</span>
            </button>
          )}
          {drop.type === 'image' && (
            <>
              <button type="button" className="action-btn" onClick={onCopyImage} disabled={copying} title="Copy image langsung ke clipboard">
                {copying ? '⏳' : '📸'} <span>{copying ? 'Copying...' : 'Copy Image'}</span>
              </button>
              <button type="button" className="action-btn" onClick={onDownload} title="Download">
                💾 <span>Download</span>
              </button>
            </>
          )}
          {drop.type === 'file' && (
            <button type="button" className="action-btn" onClick={onDownload} title="Download">
              ⬇️ <span>Download</span>
            </button>
          )}
          <button type="button" className="action-btn btn-delete" onClick={() => onDelete(drop)} title="Hapus" aria-label="Hapus drop">
            🗑️
          </button>
        </div>
      </div>

      {drop.type === 'text' && <div className="item-text-body">{drop.content}</div>}

      {drop.type === 'image' && (
        <>
          <div className="item-image-wrapper">
            {signedUrl.data ? (
              <img src={signedUrl.data} alt={drop.file_name || 'Gambar'} loading="lazy" onClick={onOpenImage} />
            ) : (
              <div className="item-image-placeholder" aria-busy={signedUrl.isPending}>
                {signedUrl.isError ? 'Gambar tidak bisa dimuat' : 'Memuat gambar...'}
              </div>
            )}
          </div>
          {drop.content && <div className="item-text-body" style={{ borderLeftColor: 'var(--success)' }}>{drop.content}</div>}
        </>
      )}

      {drop.type === 'file' && (
        <div className="item-file-wrapper">
          <div className="file-icon" aria-hidden="true">📄</div>
          <div className="file-info">
            <div className="file-name" title={drop.file_name ?? ''}>{drop.file_name}</div>
            <div className="file-size">{drop.file_size ? formatBytes(drop.file_size) : ''}</div>
          </div>
        </div>
      )}
    </article>
  );
}
