import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { DocCard } from '../components/DocCard';
import { ConfirmDialog } from '../components/ui/Modal';
import { DocForm } from '../components/DocForm';
import { useStore } from '../state/store';
import { useToast } from '../components/ui/Toast';
import { CATEGORIES, CATEGORY_META, type Category, type DocumentItem, type DocKind } from '../lib/types';
import { formatNumber } from '../lib/format';
import { usePageMeta, usePersistentState } from '../lib/hooks';
import { ownerOf, teacherNameMap } from '../lib/owner';

type SortKey = 'terbaru' | 'judul' | 'kategori' | 'populer';
type ViewMode = 'grid' | 'list';

interface Props {
  navigate: (path: string) => void;
  onOpenDoc: (id: string) => void;
  initialQuery?: string;
  initialCategory?: string;
  /** `?edit=<id>` — open the form pre-filled with this document. */
  initialEditId?: string;
  autoOpenForm?: boolean;
  onConsumeParams: () => void;
}

export function Arsip({
  navigate,
  onOpenDoc,
  initialQuery,
  initialCategory,
  initialEditId,
  autoOpenForm,
  onConsumeParams,
}: Props) {
  usePageMeta('Arsip Dokumen — ADM PKKS', 'Telusuri, filter, dan kelola seluruh dokumen PKKS.');

  const { state, actions } = useStore();
  const toast = useToast();
  const [query, setQuery] = usePersistentState<string>('archive.query', '');
  const [category, setCategory] = useState<Category | 'semua'>((initialCategory as Category) || 'semua');
  const [kind, setKind] = useState<DocKind | 'semua'>('semua');
  const [teacher, setTeacher] = useState<string>('semua');
  const [sort, setSort] = usePersistentState<SortKey>('archive.sort', 'terbaru');
  const [view, setView] = usePersistentState<ViewMode>('archive.view', 'grid');
  const [onlyFav, setOnlyFav] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState<DocumentItem | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
    if (initialCategory) setCategory(initialCategory as Category);
    if (autoOpenForm) {
      setEditing(null);
      setFormOpen(true);
    }
    const target = initialEditId ? state.docs.find((d) => d.id === initialEditId) : undefined;
    if (target) {
      setEditing(target);
      setFormOpen(true);
    }
    if (initialQuery || initialCategory || autoOpenForm || initialEditId) onConsumeParams();
  }, [initialQuery, initialCategory, autoOpenForm, initialEditId, state.docs, onConsumeParams]);

  const teacherName = useMemo(() => teacherNameMap(state.teachers), [state.teachers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    let list = state.docs.filter((doc) => {
      if (category !== 'semua' && doc.category !== category) return false;
      if (kind !== 'semua' && doc.kind !== kind) return false;
      if (teacher !== 'semua' && doc.teacherId !== teacher) return false;
      if (onlyFav && !doc.favorite) return false;
      if (!terms.length) return true;
      const haystack = [
        doc.title,
        doc.description,
        doc.category,
        doc.periode,
        doc.tags.join(' '),
        doc.fileName ?? '',
        ownerOf(doc, teacherName),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });

    list = [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      switch (sort) {
        case 'judul':
          return a.title.localeCompare(b.title, 'id');
        case 'kategori':
          return a.category.localeCompare(b.category, 'id') || a.title.localeCompare(b.title, 'id');
        case 'populer':
          return b.views - a.views;
        default:
          return +new Date(b.updatedAt) - +new Date(a.updatedAt);
      }
    });
    return list;
  }, [state.docs, query, category, kind, teacher, onlyFav, sort, teacherName]);

  const activeFilters =
    (category !== 'semua' ? 1 : 0) +
    (kind !== 'semua' ? 1 : 0) +
    (teacher !== 'semua' ? 1 : 0) +
    (onlyFav ? 1 : 0) +
    (query.trim() ? 1 : 0);

  const resetFilters = () => {
    setQuery('');
    setCategory('semua');
    setKind('semua');
    setTeacher('semua');
    setOnlyFav(false);
  };

  return (
    <div className="page archive-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Arsip PKKS</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Semua dokumen kinerja
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 620 }}>
            {formatNumber(state.docs.length)} dokumen tersimpan · {formatNumber(filtered.length)} ditampilkan
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => navigate('#/drive')}
            title="Impor dari Google Drive"
          >
            <Icon name="drive" size={15} /> Impor Drive
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Icon name="plus" size={15} /> Tambah dokumen
          </button>
        </div>
      </div>

      <div className="archive-toolbar card card-pad" style={{ marginTop: 20 }}>
        <div className="toolbar-row">
          <div className="search-box" style={{ flex: '1 1 260px' }}>
            <Icon name="search" size={16} />
            <input
              className="input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul, tag, guru, atau kategori…"
              aria-label="Cari di arsip"
            />
            {query && (
              <button type="button" className="icon-btn btn-sm clear" aria-label="Hapus pencarian" onClick={() => setQuery('')}>
                <Icon name="close" size={15} />
              </button>
            )}
          </div>

          <div className="row-tight">
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <Icon name="filter" size={15} /> Filter
              {activeFilters > 0 && <span className="badge badge-accent">{activeFilters}</span>}
            </button>
            <label className="select-wrap" aria-label="Urutkan">
              <Icon name="sort" size={15} />
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="terbaru">Terbaru</option>
                <option value="judul">Judul A–Z</option>
                <option value="kategori">Kategori</option>
                <option value="populer">Paling dibuka</option>
              </select>
            </label>
            <div className="view-toggle" role="group" aria-label="Tampilan">
              <button
                type="button"
                aria-pressed={view === 'grid'}
                aria-label="Tampilan kisi"
                onClick={() => setView('grid')}
              >
                <Icon name="grid" size={16} />
              </button>
              <button
                type="button"
                aria-pressed={view === 'list'}
                aria-label="Tampilan daftar"
                onClick={() => setView('list')}
              >
                <Icon name="list" size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="chip-row" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`chip${category === 'semua' ? ' is-active' : ''}`}
            aria-pressed={category === 'semua'}
            onClick={() => setCategory('semua')}
          >
            Semua kategori
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${category === cat ? ' is-active' : ''}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
              style={category === cat ? undefined : { borderColor: CATEGORY_META[cat].color + '55' }}
            >
              {cat}
            </button>
          ))}
        </div>

        {filtersOpen && (
          <div className="filter-grid">
            <label className="field">
              <span className="label">Jenis dokumen</span>
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value as DocKind | 'semua')}>
                <option value="semua">Semua jenis</option>
                <option value="pdf">PDF</option>
                <option value="image">Gambar</option>
                <option value="link">Tautan / Drive</option>
                <option value="note">Catatan</option>
                <option value="video">Video</option>
              </select>
            </label>
            <label className="field">
              <span className="label">Guru / pemilik</span>
              <select className="select" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                <option value="semua">Semua guru</option>
                {state.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="switch" style={{ alignSelf: 'end', minHeight: 44 }}>
              <input type="checkbox" checked={onlyFav} onChange={(e) => setOnlyFav(e.target.checked)} />
              <span className="track" />
              Hanya favorit
            </label>
            <button type="button" className="btn btn-sm btn-ghost" style={{ alignSelf: 'end' }} onClick={resetFilters}>
              <Icon name="refresh" size={14} /> Reset filter
            </button>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty" style={{ marginTop: 24 }}>
          <span className="empty-icon">
            <Icon name="search" size={22} />
          </span>
          <strong>Tidak ada dokumen yang cocok</strong>
          <p className="tiny" style={{ maxWidth: 420 }}>
            Coba ubah kata kunci atau reset filter. Anda juga bisa menambahkan dokumen baru ke arsip.
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-sm" onClick={resetFilters}>
              Reset filter
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Icon name="plus" size={14} /> Tambah dokumen
            </button>
          </div>
        </div>
      ) : view === 'grid' ? (
        <div className="doc-grid" style={{ marginTop: 22 }}>
          {filtered.map((doc) => (
            <div key={doc.id} className="doc-card-wrap">
              <DocCard
                doc={doc}
                teacherName={ownerOf(doc, teacherName)}
                onOpen={onOpenDoc}
                onToggleFavorite={actions.toggleFavorite}
              />
              <div className="doc-card-tools">
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label={`Sematkan ${doc.title}`}
                  aria-pressed={doc.pinned}
                  onClick={() => actions.togglePinned(doc.id)}
                  title={doc.pinned ? 'Lepas sematan' : 'Sematkan'}
                >
                  <Icon name="pin" size={14} filled={doc.pinned} />
                </button>
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label={`Edit ${doc.title}`}
                  onClick={() => {
                    setEditing(doc);
                    setFormOpen(true);
                  }}
                  title="Edit"
                >
                  <Icon name="edit" size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label={`Hapus ${doc.title}`}
                  onClick={() => setDeleting(doc)}
                  title="Hapus"
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="archive-list card" style={{ marginTop: 22 }}>
          <table>
            <caption className="sr-only">Daftar dokumen PKKS</caption>
            <thead>
              <tr>
                <th scope="col">Judul</th>
                <th scope="col">Kategori</th>
                <th scope="col">Pemilik</th>
                <th scope="col">Diperbarui</th>
                <th scope="col" className="num">
                  Dibuka
                </th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <button type="button" className="list-title" onClick={() => onOpenDoc(doc.id)}>
                      <Icon name="file" size={15} />
                      <span>{doc.title}</span>
                      {doc.favorite && <Icon name="star" size={13} filled className="fav-mark" />}
                    </button>
                  </td>
                  <td>
                    <span className="badge" style={{ background: CATEGORY_META[doc.category]?.tint, color: CATEGORY_META[doc.category]?.color }}>
                      {doc.category}
                    </span>
                  </td>
                  <td className="muted">{ownerOf(doc, teacherName)}</td>
                  <td className="muted mono">{new Date(doc.updatedAt).toLocaleDateString('id-ID')}</td>
                  <td className="num">{doc.views}</td>
                  <td>
                    <div className="row-tight" style={{ justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="icon-btn btn-sm"
                        aria-label={`Edit ${doc.title}`}
                        onClick={() => {
                          setEditing(doc);
                          setFormOpen(true);
                        }}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn btn-sm"
                        aria-label={`Hapus ${doc.title}`}
                        onClick={() => setDeleting(doc)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DocForm
        open={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={(id, created) => {
          setFormOpen(false);
          setEditing(null);
          if (created) onOpenDoc(id);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus dokumen?"
        message={`“${deleting?.title ?? ''}” akan dihapus dari arsip. Berkas asli di Google Drive tidak terhapus.`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          actions.deleteDoc(target.id);
          toast.success(`“${target.title}” dihapus dari arsip.`, {
            label: 'Urungkan',
            // Restoring re-adds the record; the file itself is still in IndexedDB
            // because it is only purged when the archive is wiped.
            onClick: () => actions.restoreDoc(target),
          });
        }}
      />
    </div>
  );
}
