import clsx from 'clsx';
import { Camera, File as FileIcon, FileImage, History, LoaderCircle, Paperclip, Send, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { MAX_FILE_BYTES } from '../lib/config';
import { canPreviewFile, isImageFile } from '../lib/dropUtils';
import { formatBytes } from '../lib/format';
import { fileKey, type ComposerState } from '../hooks/useComposer';

interface AttachmentProps {
  file: File;
  onRemove: () => void;
  /** 0..1 saat sedang/sudah diunggah sebagian. */
  progress?: number;
  /** Berkas ini terputus sebelumnya — akan dilanjutkan dari posisi terakhir. */
  resumes?: boolean;
  disabled?: boolean;
}

function Attachment({ file, onRemove, progress, resumes, disabled }: AttachmentProps) {
  // Pratinjau hanya untuk foto ringan: RAW/gambar sangat besar di-decode penuh & bisa membuat Safari iOS memuat ulang tab
  const url = useMemo(() => (canPreviewFile(file) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  const tooBig = file.size > MAX_FILE_BYTES;
  const pct = progress === undefined ? null : Math.floor(progress * 100);

  return (
    <li className={clsx('relative flex w-52 max-w-[75vw] shrink-0 items-center gap-2 overflow-hidden rounded-2xl border bg-page p-2 pr-8', tooBig ? 'border-danger' : 'border-line')}>
      {url ? (
        <img src={url} alt="" decoding="async" className="size-10 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-tint text-accent" aria-hidden="true">
          {isImageFile(file) ? <FileImage size={18} /> : <FileIcon size={18} />}
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium" title={file.name}>{file.name}</span>
        <span className={clsx('block text-[11px]', tooBig ? 'text-danger' : 'text-muted')}>
          {tooBig ? 'Lebih dari 50 MB' : pct !== null ? `${formatBytes(file.size)} · ${pct}%` : resumes ? `${formatBytes(file.size)} · lanjut` : formatBytes(file.size)}
        </span>
      </span>
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Batalkan ${file.name}`}
        className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full text-muted hover:bg-subtle hover:text-ink disabled:opacity-40"
      >
        <X size={14} />
      </button>
      {pct !== null && (
        <span
          className="absolute inset-x-0 bottom-0 h-1 bg-subtle"
          role="progressbar"
          aria-label={`Kemajuan unggah ${file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <span className="block h-full bg-accent-soft transition-[width]" style={{ width: `${pct}%` }} />
        </span>
      )}
    </li>
  );
}

export function Composer({ composer }: { composer: ComposerState }) {
  const { text, setText, files, addFiles, removeFile, clearFiles, send, progress, fileProgress, pendingNotQueued, pendingKeys, dismissPending } = composer;
  const fileInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [dragging, setDragging] = useState(false);
  const sending = progress !== null;

  // Tinggi kotak teks mengikuti isi (maks ±12 baris)
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [text]);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      send();
    }
  }

  return (
    <section
      aria-label="Kirim drop"
      className={clsx(
        'flex min-w-0 flex-col gap-3 rounded-3xl border-[1.5px] border-dashed bg-surface p-4 transition-colors sm:p-5',
        dragging ? 'border-accent bg-accent-tint' : 'border-line-strong'
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <textarea
        ref={textarea}
        id="dropText"
        aria-label="Teks yang akan dikirim"
        placeholder={dragging ? 'Lepaskan untuk melampirkan…' : 'Tempel teks, atau seret foto & berkas ke sini…'}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        className="min-h-20 w-full resize-none bg-transparent text-base leading-relaxed text-ink placeholder:text-dim focus:outline-none"
      />

      {pendingNotQueued.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl bg-warn-tint p-3 text-sm text-warn" role="status">
          <p className="flex items-start gap-2 font-medium">
            <History size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Unggahan sebelumnya terputus ({pendingNotQueued.length} berkas: {pendingNotQueued.slice(0, 3).map((p) => p.name).join(', ')}
              {pendingNotQueued.length > 3 ? ', …' : ''}). Pilih ulang berkas yang sama, unggahan dilanjutkan dari posisi terakhir.
            </span>
          </p>
          <div className="flex flex-wrap gap-2 pl-6">
            <button type="button" onClick={() => fileInput.current?.click()} className="h-8 rounded-full bg-surface px-3 text-xs font-semibold text-ink hover:bg-subtle">
              Pilih ulang berkas
            </button>
            <button type="button" onClick={dismissPending} className="h-8 rounded-full px-3 text-xs font-semibold hover:bg-surface">
              Abaikan
            </button>
          </div>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{files.length} lampiran</span>
            <button type="button" onClick={clearFiles} disabled={sending} className="rounded-lg px-2 py-1 font-medium hover:bg-subtle hover:text-ink disabled:opacity-40">
              Hapus semua lampiran
            </button>
          </div>
          <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Lampiran">
            {files.map((file, i) => (
              <Attachment
                key={`${fileKey(file)}-${i}`}
                file={file}
                onRemove={() => removeFile(i)}
                progress={fileProgress[fileKey(file)]}
                resumes={!sending && pendingKeys.has(fileKey(file))}
                disabled={sending}
              />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-subtle px-3.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <Paperclip size={16} aria-hidden="true" />
          Berkas
        </button>
        <button
          type="button"
          onClick={() => photoInput.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-subtle px-3.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <Camera size={16} aria-hidden="true" />
          Foto
        </button>
        <span className="text-xs text-dim max-md:hidden">⌘/Ctrl+V di mana saja · ⌘/Ctrl+Enter kirim</span>
        <span className="flex-1" />
        <button
          type="button"
          id="sendDropBtn"
          onClick={send}
          disabled={sending}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-bold text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-70"
        >
          {sending ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
          {progress ?? 'Kirim'}
        </button>
      </div>

      <input
        ref={fileInput}
        type="file"
        data-testid="file-input"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </section>
  );
}
