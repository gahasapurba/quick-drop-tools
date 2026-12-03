import clsx from 'clsx';
import {
  ClipboardCopy,
  Copy,
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  ImageOff,
  LoaderCircle,
  Monitor,
  Pencil,
  Pin,
  PinOff,
  Smartphone,
  Timer,
  Trash2
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { copyImage, copyText, saveBlob } from '../lib/clipboard';
import { canPreviewDrop, storagePathOf } from '../lib/dropUtils';
import { formatBytes, formatTime } from '../lib/format';
import { daysUntilExpiry, fileExtension, fileKind, linkify, type FileKind } from '../lib/presentation';
import { useSignedUrl } from '../lib/queries';
import { downloadBlob, type Drop } from '../lib/supabase';
import { IconButton } from '../ui/Button';
import { Menu } from '../ui/Menu';
import { useToast } from './Toasts';

const KIND_ICON: Record<FileKind, ReactNode> = {
  pdf: <FileText size={22} />,
  doc: <FileText size={22} />,
  image: <FileImage size={22} />,
  video: <FileVideo size={22} />,
  audio: <FileAudio size={22} />,
  archive: <FileArchive size={22} />,
  sheet: <FileSpreadsheet size={22} />,
  code: <FileCode size={22} />,
  other: <FileIcon size={22} />
};

const fullDate = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });

function TextBody({ content }: { content: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !expanded) setOverflowing(el.scrollHeight > el.clientHeight + 2);
  }, [content, expanded]);

  return (
    <div className="px-4 pt-4 pb-3">
      <p
        ref={ref}
        className={clsx('text-[15px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]', !expanded && 'line-clamp-[10]')}
      >
        {linkify(content).map((part, i) =>
          part.type === 'link' ? (
            <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">
              {part.value}
            </a>
          ) : (
            <span key={i}>{part.value}</span>
          )
        )}
      </p>
      {(overflowing || expanded) && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="-ml-1 mt-1 min-h-7 rounded-lg px-1 text-sm font-semibold text-accent hover:text-accent-hover">
          {expanded ? 'Ringkas' : 'Tampilkan semua'}
        </button>
      )}
    </div>
  );
}

export interface DropActions {
  onDelete: (drop: Drop) => void;
  onEdit: (drop: Drop) => void;
  onTogglePin: (drop: Drop) => void;
  /** Masa simpan pemilik (hari); null = tidak pernah. undefined = belum dimuat. */
  retentionDays: number | null | undefined;
}

interface Props extends DropActions {
  drop: Drop;
}

const isPhone = (device: string) => /^(iPhone|Android|iPad)/.test(device);

export function DropCard({ drop, onDelete, onEdit, onTogglePin, retentionDays }: Props) {
  const { showToast } = useToast();
  const path = storagePathOf(drop);
  // RAW/foto sangat besar tidak di-decode (bisa membuat Safari iPhone memuat ulang tab): tampil sebagai kartu berkas
  const preview = drop.type === 'image' && canPreviewDrop(drop);
  const signedUrl = useSignedUrl(preview ? path : null);
  const [copying, setCopying] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const name = drop.file_name || path?.split('/').pop() || 'berkas';
  const daysLeft = retentionDays === undefined ? null : daysUntilExpiry(drop.created_at, drop.pinned, retentionDays);

  async function onCopyText() {
    try {
      await copyText(drop.content ?? '');
      showToast('Teks disalin ke clipboard', 'success');
    } catch {
      showToast('Gagal menyalin teks', 'error');
    }
  }

  async function onCopyImage() {
    if (!path) return;
    setCopying(true);
    try {
      await copyImage(() => downloadBlob(path));
      showToast('Gambar disalin — siap di-paste (⌘/Ctrl+V)', 'success');
    } catch (err) {
      console.error('Copy image:', err);
      showToast('Browser ini tidak bisa menyalin gambar. Pakai Unduh atau klik kanan › Salin gambar.', 'error');
    } finally {
      setCopying(false);
    }
  }

  async function onDownload() {
    if (!path) return;
    try {
      saveBlob(await downloadBlob(path), name);
    } catch (err) {
      showToast(`Gagal mengunduh: ${(err as Error).message}`, 'error');
    }
  }

  function onOpenImage() {
    // window.open harus langsung di klik (Safari memblokir popup setelah await)
    if (signedUrl.data) window.open(signedUrl.data, '_blank', 'noopener');
  }

  return (
    <article
      className="overflow-hidden rounded-[18px] border border-line bg-surface shadow-card [animation:card-in_180ms_ease-out]"
      data-testid="drop-card"
      aria-label={drop.type === 'text' ? 'Drop teks' : `${drop.type === 'image' ? 'Gambar' : 'Berkas'} ${name}`}
    >
      {drop.type === 'text' && <TextBody content={drop.content ?? ''} />}

      {preview && (
        <>
          {signedUrl.data && !imgFailed ? (
            <button type="button" onClick={onOpenImage} className="block w-full bg-subtle" aria-label={`Buka ${name} di tab baru`}>
              <img src={signedUrl.data} alt={name} loading="lazy" onError={() => setImgFailed(true)} className="max-h-[520px] w-full object-cover" />
            </button>
          ) : (
            <div className="grid aspect-[4/3] place-items-center bg-subtle text-sm text-muted" aria-busy={signedUrl.isPending}>
              {signedUrl.isError || imgFailed ? (
                <span className="flex flex-col items-center gap-2"><ImageOff size={22} aria-hidden="true" />Gambar tidak bisa dimuat</span>
              ) : (
                <LoaderCircle size={22} className="animate-spin" aria-label="Memuat gambar" />
              )}
            </div>
          )}
          {drop.content && <p className="px-4 pt-3 text-sm whitespace-pre-wrap text-muted">{drop.content}</p>}
        </>
      )}

      {drop.type !== 'text' && !preview && (
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <span className="grid h-13 w-11 shrink-0 place-items-center rounded-xl bg-accent-tint text-accent" aria-hidden="true">
            {KIND_ICON[fileKind(name)]}
          </span>
          <div className="min-w-0">
            <p className="line-clamp-2 text-[15px] font-semibold [overflow-wrap:anywhere]" title={name}>{name}</p>
            <p className="text-[13px] text-muted">
              {formatBytes(drop.file_size)}
              {fileExtension(name) && ` · ${fileExtension(name).toUpperCase()}`}
            </p>
          </div>
        </div>
      )}

      {drop.type === 'image' && !preview && drop.content && (
        <p className="px-4 pb-3 text-sm whitespace-pre-wrap text-muted">{drop.content}</p>
      )}

      {daysLeft !== null && daysLeft <= 3 && (
        <p className="mx-4 mb-2 flex items-center gap-1.5 rounded-lg bg-warn-tint px-2.5 py-1.5 text-xs font-medium text-warn">
          <Timer size={13} aria-hidden="true" />
          {daysLeft === 0 ? 'Terhapus otomatis malam ini' : `Terhapus otomatis dalam ${daysLeft} hari`} · sematkan untuk menyimpan
        </p>
      )}

      <footer className="flex items-center gap-1 border-t border-line py-1.5 pr-1.5 pl-4">
        <div className="min-w-0 flex-1 leading-tight">
          <time
            dateTime={drop.created_at}
            title={`${fullDate(drop.created_at)}${drop.type === 'image' && drop.file_size ? ` · ${formatBytes(drop.file_size)}` : ''}${drop.updated_at ? ' · diedit' : ''}`}
            className="flex items-center gap-1 truncate text-xs text-dim"
          >
            {drop.pinned && <Pin size={12} className="shrink-0 text-accent" aria-label="Disematkan" />}
            <span className="truncate">{formatTime(drop.created_at)}{drop.updated_at ? ' · diedit' : ''}</span>
          </time>
          {drop.device && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-dim" title={`Dikirim dari ${drop.device}`}>
              {isPhone(drop.device) ? <Smartphone size={11} className="shrink-0" aria-hidden="true" /> : <Monitor size={11} className="shrink-0" aria-hidden="true" />}
              <span className="truncate" data-testid="drop-device">{drop.device}</span>
            </p>
          )}
        </div>
        {drop.type === 'text' && (
          <IconButton label="Salin teks" onClick={onCopyText}>
            <Copy size={17} />
          </IconButton>
        )}
        {preview && (
          <IconButton label="Salin gambar" onClick={onCopyImage} disabled={copying}>
            {copying ? <LoaderCircle size={17} className="animate-spin" /> : <ClipboardCopy size={17} />}
          </IconButton>
        )}
        {drop.type !== 'text' && (
          <IconButton label="Unduh" onClick={onDownload}>
            <Download size={17} />
          </IconButton>
        )}
        <Menu
          label="Aksi lain"
          items={[
            {
              label: drop.pinned ? 'Lepas sematan' : 'Sematkan',
              icon: drop.pinned ? <PinOff size={17} aria-hidden="true" /> : <Pin size={17} aria-hidden="true" />,
              onSelect: () => onTogglePin(drop)
            },
            { label: 'Edit', icon: <Pencil size={17} aria-hidden="true" />, onSelect: () => onEdit(drop) },
            { label: 'Hapus', icon: <Trash2 size={17} aria-hidden="true" />, onSelect: () => onDelete(drop), tone: 'danger' }
          ]}
        />
      </footer>
    </article>
  );
}
