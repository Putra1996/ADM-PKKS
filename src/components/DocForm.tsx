import { useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { Icon } from './ui/Icon';
import { useToast } from './ui/Toast';
import { useStore } from '../state/store';
import { CATEGORIES, PERIODE_OPTIONS, type Category, type DocumentItem, type DocKind } from '../lib/types';
import { parseDriveLink, drivePreviewUrl, mimeLabel } from '../lib/drive';
import { putFile, isBlobStoreAvailable } from '../lib/blobStore';
import { fileKind, formatBytes } from '../lib/format';

interface Props {
  open: boolean;
  initial: DocumentItem | null;
  onClose: () => void;
  onSaved?: (id: string, created: boolean) => void;
}

type SourceMode = 'drive' | 'upload' | 'link' | 'note';

export function DocForm({ open, initial, onClose, onSaved }: Props) {
  const { state, actions, newId } = useStore();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<SourceMode>('drive');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('Perencanaan');
  const [teacherId, setTeacherId] = useState(state.teachers[0]?.id ?? '');
  const [periode, setPeriode] = useState<string>(PERIODE_OPTIONS[0]);
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [driveLink, setDriveLink] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [storedFile, setStoredFile] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setBusy(false);
    setFile(null);
    setStoredFile(Boolean(initial?.blobKey || initial?.url));
    if (initial) {
      setTitle(initial.title);
      setCategory(initial.category);
      setTeacherId(initial.teacherId);
      setPeriode(initial.periode);
      setDescription(initial.description);
      setTagsText(initial.tags.join(', '));
      setMode(
        initial.kind === 'note'
          ? 'note'
          : initial.driveFileId
            ? 'drive'
            : initial.source === 'local' || initial.blobKey
              ? 'upload'
              : 'link',
      );
      setDriveLink(initial.driveFileId ? `https://drive.google.com/file/d/${initial.driveFileId}/view` : '');
      setExternalUrl(initial.url ?? '');
      setNoteContent(initial.content ?? '');
    } else {
      setTitle('');
      setCategory('Perencanaan');
      setTeacherId(state.teachers[0]?.id ?? '');
      setPeriode(PERIODE_OPTIONS[0]);
      setDescription('');
      setTagsText('');
      setDriveLink('');
      setExternalUrl('');
      setNoteContent('');
      setMode('drive');
    }
  }, [open, initial]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = 'Judul dokumen wajib diisi.';
    if (title.trim().length > 140) next.title = 'Judul maksimal 140 karakter.';

    if (mode === 'drive' && !driveLink.trim()) next.driveLink = 'Tempel tautan Google Drive dokumen.';
    if (mode === 'drive' && driveLink.trim() && !parseDriveLink(driveLink.trim())) {
      next.driveLink = 'Tautan Drive tidak dikenali. Contoh: https://drive.google.com/file/d/ID/view';
    }
    // A document may keep a relative/app file (samples live under /sample/…),
    // so only require http(s) for the links the user actually typed.
    if (mode === 'link') {
      if (!externalUrl.trim()) next.externalUrl = 'Alamat tautan wajib diisi.';
      else if (!/^(https?:\/\/|\/|\.{0,2}\/)/i.test(externalUrl.trim()))
        next.externalUrl = 'Tautan harus diawali http:// atau https://';
    }
    if (mode === 'note' && noteContent.trim().length < 10) next.note = 'Isi catatan minimal 10 karakter.';
    if (mode === 'upload' && !file && !storedFile) next.file = 'Pilih berkas PDF atau gambar.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      const id = initial?.id ?? newId('doc');
      let url = initial?.url;
      let driveFileId = initial?.driveFileId;
      let kind: DocKind = 'link';
      let blobKey = initial?.blobKey;
      let fileName = initial?.fileName;
      let mimeType = initial?.mimeType;
      let sizeLabel = initial?.sizeLabel;
      let source: DocumentItem['source'] = 'url';

      if (mode === 'drive') {
        const parsed = parseDriveLink(driveLink);
        if (!parsed) throw new Error('Tautan Drive tidak valid.');
        driveFileId = parsed.fileId;
        url = drivePreviewUrl(parsed.fileId);
        source = 'drive';
        if (parsed.kind === 'folder') {
          // A folder link is a container, not a readable document: keep it as a
          // link so the reader does not promise a page-by-page book view.
          kind = 'link';
          mimeType = undefined;
          fileName = undefined;
          sizeLabel = 'Folder Google Drive';
        } else {
          // Google's previewer renders PDF, DOCX/XLSX/PPTX and images page by
          // page, so "Mode Buku" works for those even though the real mime type
          // is not known from a link. Only archives/binaries (ZIP, RAR, APK…)
          // cannot be previewed and are demoted to a plain link.
          const hint = `${title} ${driveLink}`.toLowerCase();
          const unpreviewable = /\.(zip|rar|7z|tar|gz|bz2|exe|apk|iso|dmg)$/.test(hint);
          kind = unpreviewable ? 'link' : 'pdf';
          mimeType = kind === 'pdf' ? mimeType ?? 'application/pdf' : undefined;
          fileName = kind === 'pdf' ? fileName ?? `${title.trim()}.pdf` : undefined;
          sizeLabel = kind === 'pdf' ? sizeLabel ?? 'Di Google Drive' : 'Berkas Google Drive';
        }
      } else if (mode === 'upload') {
        if (file) {
          blobKey = `blob-${id}`;
          await putFile(file, blobKey);
          fileName = file.name;
          mimeType = file.type;
          sizeLabel = formatBytes(file.size);
          kind = fileKind(file.name, file.type);
          url = undefined;
          driveFileId = undefined;
          source = 'local';
        } else if (initial?.url) {
          kind = initial.kind;
        }
      } else if (mode === 'link') {
        url = externalUrl.trim();
        kind = fileKind(url, '');
        source = 'url';
        driveFileId = undefined;
        blobKey = undefined;
      } else {
        kind = 'note';
        url = undefined;
        driveFileId = undefined;
        blobKey = undefined;
        source = 'note';
        mimeType = 'text/plain';
        fileName = undefined;
        sizeLabel = undefined;
      }

      const payload: DocumentItem = {
        id,
        title: title.trim(),
        category,
        kind,
        description: description.trim(),
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8),
        teacherId,
        periode,
        source,
        driveFileId,
        url,
        mimeType,
        fileName,
        sizeLabel,
        content: mode === 'note' ? noteContent : undefined,
        createdAt: initial?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        favorite: initial?.favorite ?? false,
        pinned: initial?.pinned ?? false,
        views: initial?.views ?? 0,
        progress: initial?.progress,
        blobKey,
      };

      if (initial) {
        actions.updateDoc(initial.id, payload);
        toast.success('Perubahan dokumen disimpan.');
      } else {
        actions.addDoc(payload);
        toast.success('Dokumen ditambahkan ke arsip.');
      }
      onSaved?.(id, !initial);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan dokumen.');
    } finally {
      setBusy(false);
    }
  };

  const fileHint = file
    ? `${file.name} · ${formatBytes(file.size)}`
    : initial?.fileName
      ? `Berkas tersimpan: ${initial.fileName} — unggah berkas baru hanya bila ingin menggantinya.`
      : initial?.url
        ? 'Berkas sudah tertaut; unggah berkas baru hanya bila ingin menggantinya.'
        : 'PDF atau gambar, maksimal 25 MB.';

  return (
    <Modal
      open={open}
      title={initial ? 'Edit dokumen' : 'Tambah dokumen'}
      description="Dokumen dapat berupa berkas Google Drive, unggahan PDF/gambar, tautan, atau catatan langsung."
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={busy}>
            {busy ? (
              <>
                <Icon name="refresh" size={15} /> Menyimpan…
              </>
            ) : (
              <>
                <Icon name="check" size={15} /> {initial ? 'Simpan perubahan' : 'Simpan dokumen'}
              </>
            )}
          </button>
        </>
      }
    >
      <div className="segmented" role="tablist" aria-label="Sumber dokumen">
        {(
          [
            ['drive', 'drive', 'Google Drive'],
            ['upload', 'upload', 'Unggah berkas'],
            ['link', 'link', 'Tautan'],
            ['note', 'note', 'Catatan'],
          ] as const
        ).map(([value, icon, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            className={mode === value ? 'is-active' : ''}
            onClick={() => setMode(value)}
          >
            <Icon name={icon} size={15} />
            {label}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="label">Judul dokumen *</span>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Contoh: SKP 2026 — Rencana Hasil Kerja"
          aria-invalid={Boolean(errors.title)}
        />
        {errors.title && (
          <span className="error-text">
            <Icon name="alert" size={13} /> {errors.title}
          </span>
        )}
      </label>

      <div className="form-grid">
        <label className="field">
          <span className="label">Kategori</span>
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Guru / pemilik</span>
          <select className="select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">Tanpa pemilik</option>
            {state.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {errors.teacher && <span className="error-text">{errors.teacher}</span>}
        </label>
        <label className="field">
          <span className="label">Periode</span>
          <select className="select" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {PERIODE_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Tag (pisahkan koma)</span>
          <input
            className="input"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="skp, rencana, 2026"
          />
        </label>
      </div>

      {mode === 'drive' && (
        <label className="field">
          <span className="label">Tautan Google Drive *</span>
          <input
            className="input"
            value={driveLink}
            onChange={(e) => setDriveLink(e.target.value)}
            placeholder="https://drive.google.com/file/d/FILE_ID/view"
            aria-invalid={Boolean(errors.driveLink)}
            inputMode="url"
          />
          {errors.driveLink ? (
            <span className="error-text">
              <Icon name="alert" size={13} /> {errors.driveLink}
            </span>
          ) : (
            <span className="hint">
              Pastikan berkas dibagikan <strong>“Siapa saja yang memiliki link”</strong> agar dapat ditampilkan.
              Tautan <em>folder</em> juga diterima, tetapi hanya sebagai tautan — untuk Mode Buku, tempel tautan
              berkas PDF-nya (bukan folder atau ZIP).
            </span>
          )}
        </label>
      )}

      {mode === 'upload' && (
        <div className="field">
          <span className="label">Berkas dokumen</span>
          <button type="button" className="dropzone" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={22} />
            <strong>{file ? 'Ganti berkas' : 'Pilih berkas PDF atau gambar'}</strong>
            <span className="tiny">{fileHint}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            aria-label="Pilih berkas dokumen"
            hidden
            onChange={(e) => {
              const selected = e.target.files?.[0] ?? null;
              setFile(selected);
              if (selected && !title.trim()) {
                setTitle(selected.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
              }
            }}
          />
          {errors.file && <span className="error-text">{errors.file}</span>}
          {!isBlobStoreAvailable() && (
            <span className="hint">Penyimpanan lokal tidak tersedia; unggahan mungkin tidak bertahan setelah ditutup.</span>
          )}
        </div>
      )}

      {mode === 'link' && (
        <label className="field">
          <span className="label">Alamat tautan *</span>
          <input
            className="input"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://contoh.sch.id/dokumen.pdf"
            inputMode="url"
            aria-invalid={Boolean(errors.externalUrl)}
          />
          {errors.externalUrl && (
            <span className="error-text">
              <Icon name="alert" size={13} /> {errors.externalUrl}
            </span>
          )}
        </label>
      )}

      {mode === 'note' && (
        <label className="field">
          <span className="label">Isi catatan *</span>
          <textarea
            className="textarea"
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Tulis ringkasan atau isi dokumen di sini…"
            style={{ minHeight: 160 }}
          />
          {errors.note && <span className="error-text">{errors.note}</span>}
        </label>
      )}

      <label className="field">
        <span className="label">Deskripsi singkat</span>
        <textarea
          className="textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Apa isi dokumen ini dan mengapa penting?"
          style={{ minHeight: 84 }}
        />
        <span className="hint">{description.length}/280 karakter</span>
      </label>

      {mode === 'upload' && file && file.type.startsWith('image/') && (
        <p className="tiny">
          <Icon name="info" size={13} /> Gambar akan ditampilkan langsung di mode baca. Format yang didukung: PDF, JPG,
          PNG, WEBP.
        </p>
      )}
      {initial?.driveFileId && mode === 'drive' && (
        <p className="tiny">
          <Icon name="drive" size={13} /> Berkas Drive terdeteksi ({mimeLabel(initial.mimeType)}). ID: {initial.driveFileId}
        </p>
      )}
    </Modal>
  );
}
