import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { Icon } from './ui/Icon';
import { useStore } from '../state/store';
import { CATEGORY_META } from '../lib/types';

const RECENT_KEY_HINT = 'Coba: “observasi”, “SKP”, “refleksi”, atau nama guru';

export function SearchDialog({
  open,
  onClose,
  onOpenDoc,
  onOpenArchive,
}: {
  open: boolean;
  onClose: () => void;
  onOpenDoc: (id: string) => void;
  onOpenArchive: (query: string) => void;
}) {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const teacherName = useMemo(() => {
    const map = new Map(state.teachers.map((t) => [t.id, t.name]));
    return map;
  }, [state.teachers]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/);
    return state.docs
      .map((doc) => {
        const haystack = [
          doc.title,
          doc.description,
          doc.category,
          doc.periode,
          doc.fileName ?? '',
          doc.tags.join(' '),
          teacherName.get(doc.teacherId) ?? '',
        ]
          .join(' ')
          .toLowerCase();
        const score = terms.reduce((acc, t) => (haystack.includes(t) ? acc + 1 : acc), 0);
        return { doc, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || +new Date(b.doc.updatedAt) - +new Date(a.doc.updatedAt))
      .slice(0, 7)
      .map((r) => r.doc);
  }, [query, state.docs, teacherName]);

  const commit = (index: number) => {
    const doc = results[index];
    if (doc) {
      onOpenDoc(doc.id);
      onClose();
    } else if (query.trim()) {
      onOpenArchive(query.trim());
      onClose();
    }
  };

  return (
    <Modal open={open} title="Cari dokumen" onClose={onClose} wide>
      <div className="search-box">
        <Icon name="search" size={17} />
        <input
          ref={inputRef}
          className="input"
          type="search"
          placeholder="Ketik judul, kategori, tag, atau nama guru…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              commit(active);
            }
          }}
          aria-label="Kata kunci pencarian"
          aria-describedby="search-hint"
          autoComplete="off"
        />
      </div>
      <p className="hint" id="search-hint">
        {RECENT_KEY_HINT} · Enter untuk membuka, Esc untuk menutup
      </p>

      <div className="search-results" role="listbox" aria-label="Hasil pencarian">
        {query.trim() === '' && (
          <div className="search-empty">
            <Icon name="search" size={18} />
            <span>Mulai mengetik untuk mencari di seluruh arsip PKKS.</span>
          </div>
        )}
        {query.trim() !== '' && results.length === 0 && (
          <div className="search-empty">
            <Icon name="info" size={18} />
            <span>Tidak ada dokumen yang cocok. Coba kata kunci lain.</span>
          </div>
        )}
        {results.map((doc, i) => (
          <button
            key={doc.id}
            type="button"
            role="option"
            aria-selected={i === active}
            className={`search-result${i === active ? ' is-active' : ''}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => commit(i)}
          >
            <span
              className="search-result-icon"
              style={{ background: CATEGORY_META[doc.category]?.tint, color: CATEGORY_META[doc.category]?.color }}
            >
              <Icon name={CATEGORY_META[doc.category]?.icon ?? 'file'} size={16} />
            </span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="search-result-title">{doc.title}</span>
              <span className="search-result-sub">
                {doc.category} · {teacherName.get(doc.teacherId) ?? 'Kepala Sekolah'}
              </span>
            </span>
            <Icon name="arrowRight" size={15} />
          </button>
        ))}
      </div>

      {query.trim() !== '' && (
        <button
          type="button"
          className="btn btn-soft btn-block"
          onClick={() => {
            onOpenArchive(query.trim());
            onClose();
          }}
        >
          <Icon name="filter" size={15} /> Lihat semua hasil di Arsip
        </button>
      )}
    </Modal>
  );
}
