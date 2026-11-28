import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { isImageFile } from '../lib/dropUtils';
import { formatBytes } from '../lib/format';
import type { ComposerState } from '../hooks/useComposer';

function FilePreview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => (isImageFile(file) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <div className="preview-card">
      <button type="button" className="card-remove" onClick={onRemove} aria-label={`Batalkan ${file.name}`}>✕</button>
      {url ? (
        <img src={url} alt="" />
      ) : (
        <div style={{ fontSize: '2rem', textAlign: 'center', padding: '0.5rem 0' }} aria-hidden="true">📄</div>
      )}
      <span className="card-name" title={file.name}>{file.name}</span>
      <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>{formatBytes(file.size)}</span>
    </div>
  );
}

export function Composer({ composer }: { composer: ComposerState }) {
  const { tab, setTab, text, setText, files, addFiles, removeFile, clearFiles, send, progress } = composer;
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }

  function onTextKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      send();
    }
  }

  return (
    <section className="composer-card">
      <div className="composer-tabs" role="tablist" aria-label="Jenis drop">
        <button type="button" role="tab" aria-selected={tab === 'text'} className={`tab-btn${tab === 'text' ? ' active' : ''}`} onClick={() => setTab('text')}>
          📝 Teks
        </button>
        <button type="button" role="tab" aria-selected={tab === 'file'} className={`tab-btn${tab === 'file' ? ' active' : ''}`} onClick={() => setTab('file')}>
          📎 Gambar / File
        </button>
      </div>

      {tab === 'text' ? (
        <div className="tab-content active">
          <div className="text-input-wrap">
            <textarea
              id="dropText"
              aria-label="Teks yang akan dikirim"
              placeholder="Ketik atau paste teks di sini... (Tekan Cmd+Enter untuk kirim)"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onTextKeyDown}
            />
          </div>
        </div>
      ) : (
        <div className="tab-content active">
          <div
            className={`dropzone${dragging ? ' dragover' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInput.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <div className="dropzone-icon" aria-hidden="true">📥</div>
            <div className="dropzone-text">Sentuh untuk pilih Foto / File (Bisa pilih banyak sekaligus)</div>
            <div className="dropzone-sub">Atau Drag &amp; Drop banyak file ke sini, atau Cmd+V paste gambar</div>
            <input
              ref={fileInput}
              type="file"
              id="fileInput"
              data-testid="file-input"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {files.length > 0 && (
            <div className="files-preview-container" style={{ display: 'flex' }}>
              <div className="files-preview-header">
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>{files.length} file dipilih</span>
                <button type="button" className="clear-btn" onClick={clearFiles} style={{ fontSize: '0.78rem' }}>
                  Batalkan Semua
                </button>
              </div>
              <div className="files-preview-grid">
                {files.map((file, i) => (
                  <FilePreview key={`${file.name}-${file.size}-${file.lastModified}-${i}`} file={file} onRemove={() => removeFile(i)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="composer-footer">
        <span className="quick-hint">Tips: Paste (Cmd+V) jalan otomatis di mana saja</span>
        <button type="button" className="btn-primary" id="sendDropBtn" onClick={send} disabled={progress !== null}>
          {progress ?? '🚀 Kirim Drop'}
        </button>
      </div>
    </section>
  );
}
