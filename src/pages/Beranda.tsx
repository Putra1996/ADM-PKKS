import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Icon } from '../components/ui/Icon';
import { DocCard } from '../components/DocCard';
import { useDerived, useStore } from '../state/store';
import { CATEGORIES, CATEGORY_META, type Category } from '../lib/types';
import { formatDateLong, formatNumber, formatRelative } from '../lib/format';
import { qrDataUrl } from '../lib/qr';
import { absoluteUrl } from '../lib/router';
import { usePageMeta } from '../lib/hooks';
import { ownerOf, teacherNameMap } from '../lib/owner';
import { identityOf, withArchive, withIdentity } from '../state/identity';
import { useCloudSync } from '../state/useCloudSync';
import { archiveShareHint } from '../lib/cloud';
import { builtinStatus, subscribeBuiltin } from '../lib/builtinArchive';

interface Props {
  navigate: (path: string) => void;
  onOpenDoc: (id: string) => void;
  adminMode?: boolean;
}

export function Beranda({ navigate, onOpenDoc, adminMode = false }: Props) {
  const { state, actions } = useStore();
  const { docs, byCategory, favorites, pinned, recent, totalViews, driveCount } = useDerived();
  const [qr, setQr] = useState<string>('');

  usePageMeta(
    'ADM PKKS — Arsip Digital Pengelolaan Kinerja Kepala Sekolah',
    'Simpan, cari, dan baca dokumen Pengelolaan Kinerja Kepala Sekolah dalam satu arsip digital. Terintegrasi Google Drive, mode baca buku digital, dan akses cepat lewat kode QR.',
  );

  const cloud = useCloudSync();
  const builtin = useSyncExternalStore(subscribeBuiltin, builtinStatus, builtinStatus);
  const identity = useMemo(() => identityOf(state.profile), [state.profile]);
  const siteUrl = useMemo(
    () => absoluteUrl(withArchive(withIdentity('#/', identity), archiveShareHint(cloud.config)), state.settings.publicBaseUrl || undefined),
    [state.settings.publicBaseUrl, identity, cloud.config],
  );

  useEffect(() => {
    let alive = true;
    qrDataUrl(siteUrl, { size: 240, margin: 1, dark: '#0b3d38' }).then((url) => {
      if (alive) setQr(url);
    });
    return () => {
      alive = false;
    };
  }, [siteUrl]);

  const readCount = docs.filter((d) => (d.progress ?? 0) > 0).length;
  const completion = docs.length ? Math.round((readCount / docs.length) * 100) : 0;
  const names = useMemo(() => teacherNameMap(state.teachers), [state.teachers]);
  const teacherName = (doc: (typeof docs)[number]) => ownerOf(doc, names);

  return (
    <div className="page home">
      {adminMode && cloud.storeCount === 0 && builtin.ready && (!builtin.exists || builtin.mode === 'sementara') && (
        <section className="panel" role="status" style={{ marginBottom: 18, padding: 16, borderColor: 'var(--warning, #d49b32)' }}>
          <div className="spread" style={{ alignItems: 'center', gap: 14 }}>
            <div>
              <strong>{builtin.exists ? 'Arsip online masih sementara' : 'Arsip belum tersimpan untuk perangkat lain'}</strong>
              <p className="tiny" style={{ marginTop: 4 }}>
                {builtin.exists
                  ? 'Penyimpanan sementara dapat kosong saat fungsi dimulai ulang. Hubungkan Google Drive agar data pengawas tidak hilang.'
                  : 'Data di browser ini belum dipublikasikan. Hubungkan Google Drive sekali di perangkat admin; pengawas nanti cukup membuka QR/tautan.'}
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('#/pengaturan?tab=data')}>
              Atur penyimpanan
            </button>
          </div>
        </section>
      )}
      {/* ------------------------------------------------------------ hero */}
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="pulse-dot" aria-hidden="true" />
            Arsip digital PKKS · {state.profile.tahunAjaran}
          </span>
          <h1 className="display">
            Semua dokumen <span className="gradient-text">PKKS</span> rapi dalam satu tempat.
          </h1>
          <p className="lede hero-lede">
            Simpan berkas dari Google Drive, temukan dalam hitungan detik, lalu baca seperti buku digital.
            Akses cepat lewat kode QR — cukup pindai, langsung terbuka.
          </p>
          <div className="hero-cta">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('#/arsip')}>
              <Icon name="archive" size={18} /> Jelajahi Arsip
            </button>
            {adminMode && <button type="button" className="btn btn-lg" onClick={() => navigate('#/drive')}>
              <Icon name="drive" size={18} /> Hubungkan Drive
            </button>}
          </div>
          <dl className="hero-stats">
            <div>
              <dt>Dokumen</dt>
              <dd>{formatNumber(docs.length)}</dd>
            </div>
            <div>
              <dt>Dari Drive</dt>
              <dd>{formatNumber(driveCount)}</dd>
            </div>
            <div>
              <dt>Dibaca</dt>
              <dd>{completion}%</dd>
            </div>
            <div>
              <dt>Kunjungan</dt>
              <dd>{formatNumber(totalViews)}</dd>
            </div>
          </dl>
        </div>

        <div className="hero-side">
          <div className="qr-card">
            <div className="qr-card-head">
              <span className="badge badge-amber">
                <Icon name="qr" size={12} /> Akses cepat
              </span>
              <span className="tiny">Pindai untuk membuka</span>
            </div>
            <div className="qr-frame">
              {qr ? (
                <img src={qr} alt={`Kode QR menuju ${siteUrl}`} width={168} height={168} decoding="async" />
              ) : (
                <div className="skeleton" style={{ width: 168, height: 168, borderRadius: 12 }} />
              )}
              <span className="qr-corner tl" aria-hidden="true" />
              <span className="qr-corner tr" aria-hidden="true" />
              <span className="qr-corner bl" aria-hidden="true" />
              <span className="qr-corner br" aria-hidden="true" />
            </div>
            <p className="qr-caption">
              Tempel di papan pengumuman atau bagikan ke guru. Arahkan kamera ponsel — halaman arsip langsung terbuka.
            </p>
            {adminMode && <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-sm btn-soft" onClick={() => navigate('#/qr')}>
                <Icon name="qr" size={14} /> Buat QR lain
              </button>
              <button type="button" className="btn btn-sm" onClick={() => navigate('#/pindai')}>
                <Icon name="scan" size={14} /> Pindai
              </button>
            </div>}
          </div>

          <div className="today-card">
            <Icon name="calendar" size={16} />
            <div>
              <strong>{formatDateLong(new Date())}</strong>
              <span>
                {state.profile.schoolName} · NPSN {state.profile.npsn || '—'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- quick strip */}
      {adminMode && <section className="quick-strip" aria-label="Aksi cepat">
        {[
          { icon: 'plus', title: 'Tambah dokumen', sub: 'Tautan Drive, PDF, catatan', path: '#/arsip?tambah=1' },
          { icon: 'scan', title: 'Pindai QR', sub: 'Kamera atau unggah gambar', path: '#/pindai' },
          { icon: 'drive', title: 'Impor folder', sub: 'Tarik berkas dari Drive', path: '#/drive' },
          { icon: 'settings', title: 'Pengaturan', sub: 'Profil, tema, tampilan baca', path: '#/pengaturan' },
        ].map((a) => (
          <button key={a.title} type="button" className="quick-item" onClick={() => navigate(a.path)}>
            <span className="quick-icon">
              <Icon name={a.icon} size={18} />
            </span>
            <span>
              <strong>{a.title}</strong>
              <small>{a.sub}</small>
            </span>
            <Icon name="chevronRight" size={16} />
          </button>
        ))}
      </section>}

      {/* --------------------------------------------------------- categories */}
      <section style={{ marginTop: 44 }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">Kategori PKKS</span>
            <h2 className="h2" style={{ marginTop: 6 }}>
              Berkas terkelompok sesuai alur kinerja
            </h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('#/arsip')}>
            Semua dokumen <Icon name="arrowRight" size={15} />
          </button>
        </div>

        <div className="category-grid">
          {CATEGORIES.map((cat: Category) => {
            const meta = CATEGORY_META[cat];
            const count = byCategory.get(cat) ?? 0;
            return (
              <button
                key={cat}
                type="button"
                className="category-card"
                onClick={() => navigate(`#/arsip?kategori=${encodeURIComponent(cat)}`)}
                style={{ '--cat': meta.color, '--cat-tint': meta.tint } as React.CSSProperties}
              >
                <span className="category-icon">
                  <Icon name={meta.icon} size={20} />
                </span>
                <span className="category-name">{cat}</span>
                <span className="category-count">{count > 0 ? `${count} dokumen` : 'Belum ada'}</span>
                <span className="category-blurb">{meta.blurb}</span>
                <span className="category-link">
                  Lihat <Icon name="arrowRight" size={13} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ------------------------------------------------------- pinned + recent */}
      <section style={{ marginTop: 44 }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">Disematkan</span>
            <h2 className="h2" style={{ marginTop: 6 }}>
              Dokumen yang sering dibutuhkan
            </h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('#/arsip')}>
            {adminMode ? 'Kelola arsip' : 'Semua dokumen'} <Icon name="arrowRight" size={15} />
          </button>
        </div>

        {pinned.length === 0 ? (
          <div className="empty">
            <span className="empty-icon">
              <Icon name="pin" size={22} />
            </span>
            <strong>Belum ada dokumen disematkan</strong>
            <p className="tiny" style={{ maxWidth: 380 }}>
              Buka sebuah dokumen lalu tekan ikon sematkan agar selalu muncul di bagian atas beranda.
            </p>
          </div>
        ) : (
          <div className="doc-grid">
            {pinned.slice(0, 3).map((doc) => (
              <DocCard
                key={doc.id}
                doc={doc}
                teacherName={teacherName(doc)}
                onOpen={onOpenDoc}
                onToggleFavorite={actions.toggleFavorite}
                readOnly={!adminMode}
              />
            ))}
          </div>
        )}
      </section>

      <section className="home-columns" style={{ marginTop: 44 }}>
        <div>
          <div className="section-head">
            <div>
              <span className="eyebrow">Terbaru</span>
              <h2 className="h2" style={{ marginTop: 6 }}>
                Baru diperbarui
              </h2>
            </div>
          </div>
          <ul className="recent-list">
            {recent.map((doc) => (
              <li key={doc.id}>
                <button type="button" className="recent-item" onClick={() => onOpenDoc(doc.id)}>
                  <span
                    className="recent-icon"
                    style={{
                      background: CATEGORY_META[doc.category]?.tint,
                      color: CATEGORY_META[doc.category]?.color,
                    }}
                  >
                    <Icon name={CATEGORY_META[doc.category]?.icon ?? 'file'} size={16} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong className="recent-title">{doc.title}</strong>
                    <small>
                      {doc.category} · {teacherName(doc)}
                    </small>
                  </span>
                  <span className="tiny recent-date">{formatRelative(doc.updatedAt)}</span>
                  <Icon name="chevronRight" size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <aside className="side-stack">
          <div className="panel reading-panel">
            <div className="spread" style={{ marginBottom: 10 }}>
              <h3 className="h3">Progres membaca</h3>
              <span className="badge badge-accent">{completion}%</span>
            </div>
            <div className="progress" style={{ height: 8 }}>
              <span style={{ width: `${completion}%` }} />
            </div>
            <p className="tiny" style={{ marginTop: 10 }}>
              {readCount} dari {docs.length} dokumen sudah Anda buka. Progres tersimpan otomatis di mode baca.
            </p>
            {favorites.length > 0 && (
              <>
                <hr className="divider" style={{ marginBlock: 14 }} />
                <h4 className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase' }}>
                  Favorit
                </h4>
                <ul className="fav-list">
                  {favorites.slice(0, 4).map((doc) => (
                    <li key={doc.id}>
                      <button type="button" onClick={() => onOpenDoc(doc.id)}>
                        <Icon name="star" size={13} filled />
                        <span>{doc.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="panel activity-panel">
            <div className="spread" style={{ marginBottom: 12 }}>
              <h3 className="h3">Aktivitas terakhir</h3>
              <Icon name="history" size={16} className="muted" />
            </div>
            <ul className="activity-list">
              {state.activity.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <span className={`activity-dot activity-${a.kind}`} aria-hidden="true" />
                  <div>
                    <p>{a.message}</p>
                    <small>{formatRelative(a.at)}</small>
                  </div>
                </li>
              ))}
              {state.activity.length === 0 && <li className="tiny">Belum ada aktivitas.</li>}
            </ul>
          </div>

          <div className="panel help-panel">
            <span className="badge badge-accent">
              <Icon name="lightbulb" size={12} /> Tips
            </span>
            <h3 className="h3" style={{ marginTop: 8 }}>
              Baca seperti buku
            </h3>
            <p className="tiny" style={{ marginTop: 6 }}>
              Buka dokumen PDF lalu pilih <strong>Mode Buku</strong>. Anda bisa membalik halaman dengan geser,
              mengatur ukuran huruf, dan latar baca yang nyaman.
            </p>
            {adminMode && <button type="button" className="btn btn-sm btn-soft" onClick={() => navigate('#/bantuan')}>
              Pelajari cara pakai <Icon name="arrowRight" size={14} />
            </button>}
          </div>
        </aside>
      </section>

      {/* -------------------------------------------------------- value props */}
      <section className="values" style={{ marginTop: 52 }}>
        {[
          {
            icon: 'drive',
            title: 'Terhubung Google Drive',
            body: 'Berkas tetap tersimpan aman di Drive sekolah. Website hanya menampilkan dan menautkannya.',
          },
          {
            icon: 'qr',
            title: 'Buka lewat kode QR',
            body: 'Setiap dokumen punya kode QR sendiri. Cetak, tempel, dan pindai untuk akses instan.',
          },
          {
            icon: 'book',
            title: 'Mode baca buku digital',
            body: 'Balik halaman, atur zoom, dan pilih tema kertas, terang, gelap, atau senja.',
          },
          {
            icon: 'shield',
            title: 'Ringan & bisa offline',
            body: 'Dimuat cepat, terpasang seperti aplikasi, dan tetap terbuka saat sinyal lemah.',
          },
        ].map((v) => (
          <div key={v.title} className="value-card">
            <span className="value-icon">
              <Icon name={v.icon} size={20} />
            </span>
            <h3 className="h3">{v.title}</h3>
            <p className="tiny">{v.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
