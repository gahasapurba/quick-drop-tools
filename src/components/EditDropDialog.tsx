import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { MAX_TEXT_LENGTH } from '../lib/config';
import { replaceDropInCache } from '../lib/queries';
import { updateDrop, type Drop, type DropPatch } from '../lib/supabase';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { useToast } from './Toasts';

const field = 'w-full rounded-xl border border-line bg-page px-3.5 text-[15px] text-ink placeholder:text-dim focus:border-accent focus:outline-none';

/** Edit drop: isi teks, atau nama berkas + keterangan untuk gambar/berkas. */
export function EditDropDialog({ drop, onClose }: { drop: Drop | null; onClose: () => void }) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!drop) return;
    setContent(drop.content ?? '');
    setFileName(drop.file_name ?? '');
    setError('');
  }, [drop]);

  if (!drop) return <Dialog open={false} onClose={onClose} title="Edit drop">{null}</Dialog>;
  const isText = drop.type === 'text';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!drop) return;
    const patch: DropPatch = {};
    if (isText) {
      if (!content.trim()) return setError('Teks tidak boleh kosong.');
      if (content.length > MAX_TEXT_LENGTH) return setError(`Teks maksimal ${MAX_TEXT_LENGTH.toLocaleString('id-ID')} karakter.`);
      if (content !== drop.content) patch.content = content;
    } else {
      const name = fileName.trim();
      if (!name) return setError('Nama berkas tidak boleh kosong.');
      if (name.length > 255) return setError('Nama berkas maksimal 255 karakter.');
      if (content.length > 2000) return setError('Keterangan maksimal 2.000 karakter.');
      if (name !== drop.file_name) patch.file_name = name;
      if (content !== (drop.content ?? '')) patch.content = content;
    }
    if (Object.keys(patch).length === 0) return onClose();

    setSaving(true);
    try {
      replaceDropInCache(client, await updateDrop(drop.id, patch));
      showToast('Perubahan disimpan', 'success');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={isText ? 'Edit teks' : drop.type === 'image' ? 'Edit gambar' : 'Edit berkas'}
      description={isText ? undefined : 'Isi berkas tidak berubah; hanya nama tampilan & keterangan.'}
      footer={
        <>
          <Button onClick={onClose}>Batal</Button>
          <Button variant="primary" type="submit" form="edit-drop-form" disabled={saving} icon={saving ? <LoaderCircle size={16} className="animate-spin" /> : undefined}>
            Simpan
          </Button>
        </>
      }
    >
      <form id="edit-drop-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {isText ? (
          <div className="space-y-1.5">
            <label htmlFor="editContent" className="text-sm font-medium text-muted">Teks</label>
            <textarea
              id="editContent"
              rows={8}
              autoFocus
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') (e.currentTarget.form as HTMLFormElement).requestSubmit();
              }}
              className={`${field} min-h-40 resize-y py-3 leading-relaxed`}
            />
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <label htmlFor="editFileName" className="text-sm font-medium text-muted">Nama berkas</label>
              <input id="editFileName" autoFocus value={fileName} onChange={(e) => setFileName(e.target.value)} className={`${field} h-11`} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="editCaption" className="text-sm font-medium text-muted">Keterangan (opsional)</label>
              <textarea id="editCaption" rows={3} value={content} onChange={(e) => setContent(e.target.value)} className={`${field} resize-y py-3`} />
            </div>
          </>
        )}
        <p className="min-h-5 text-sm text-danger" role="alert">{error}</p>
      </form>
    </Dialog>
  );
}
