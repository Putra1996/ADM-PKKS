import { memo } from 'react';
import { Icon } from './ui/Icon';
import type { DocumentItem } from '../lib/types';
import { CATEGORY_META } from '../lib/types';
import { formatDateShort, percent, truncate } from '../lib/format';

const KIND_ICON: Record<DocumentItem['kind'], string> = {
  pdf: 'filePdf',
  image: 'image',
  link: 'link',
  note: 'note',
  video: 'video',
};

const KIND_LABEL: Record<DocumentItem['kind'], string> = {
  pdf: 'PDF',
  image: 'Gambar',
  link: 'Tautan',
  note: 'Catatan',
  video: 'Video',
};

interface DocCardProps {
  doc: DocumentItem;
  teacherName?: string;
  onOpen: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  compact?: boolean;
  readOnly?: boolean;
}

function DocCardBase({ doc, teacherName, onOpen, onToggleFavorite, compact = false, readOnly = false }: DocCardProps) {
  const meta = CATEGORY_META[doc.category] ?? CATEGORY_META.Lainnya;
  const inDrive = Boolean(doc.driveFileId) || doc.source === 'drive';

  return (
    <article className={`doc-card${compact ? ' doc-card-compact' : ''}`}>
      <button
        type="button"
        className="doc-open"
        onClick={() => onOpen(doc.id)}
        aria-label={`Buka dokumen ${doc.title}`}
      >
        <span className="doc-thumb" aria-hidden="true">
          <span className="doc-thumb-bg" style={{ background: meta.tint, color: meta.color }}>
            <Icon name={KIND_ICON[doc.kind] ?? 'file'} size={26} strokeWidth={1.5} />
          </span>
          <span className="doc-thumb-lines" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="doc-thumb-kind">{KIND_LABEL[doc.kind] ?? 'Dokumen'}</span>
          {inDrive && (
            <span className="doc-thumb-drive" title="Tersimpan di Google Drive">
              <Icon name="drive" size={12} /> Drive
            </span>
          )}
        </span>

        <span className="doc-body">
          <span className="doc-meta-row">
            <span className="badge badge-accent" style={{ background: meta.tint, color: meta.color }}>
              <Icon name={meta.icon} size={12} /> {doc.category}
            </span>
            {doc.pinned && (
              <span className="badge badge-outline" title="Disematkan">
                <Icon name="pin" size={11} /> Disematkan
              </span>
            )}
          </span>
          <span className="doc-title">{doc.title}</span>
          <span className="doc-desc">{truncate(doc.description, 96)}</span>
          <span className="doc-foot">
            <span className="doc-owner">
              <Icon name="user" size={13} /> {teacherName ?? 'Kepala Sekolah'}
            </span>
            <span className="doc-date">
              <Icon name="calendar" size={13} /> {formatDateShort(doc.updatedAt)}
            </span>
          </span>
          {(doc.kind === 'pdf' || doc.kind === 'note') && typeof doc.progress === 'number' && doc.progress > 0 && (
            <span className="doc-progress" title={`Progres baca ${percent(doc.progress)}`}>
              <span className="progress">
                <span style={{ width: `${Math.round(doc.progress * 100)}%` }} />
              </span>
              <small>{percent(doc.progress)} terbaca</small>
            </span>
          )}
        </span>
      </button>

      {!readOnly && <button
        type="button"
        className="doc-fav"
        aria-pressed={doc.favorite}
        aria-label={doc.favorite ? `Hapus ${doc.title} dari favorit` : `Tandai ${doc.title} sebagai favorit`}
        onClick={() => onToggleFavorite(doc.id)}
      >
        <Icon name="star" size={16} filled={doc.favorite} />
      </button>}
    </article>
  );
}

export const DocCard = memo(DocCardBase);
