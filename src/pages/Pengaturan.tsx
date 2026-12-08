import { useMemo, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { CloudSyncPanel } from '../components/CloudSyncPanel';
import { useStore } from '../state/store';
import { DEFAULT_PROFILE, defaultState, migrate, isAppState, rememberIdentity } from '../state/seed';
import { formatBytes } from '../lib/format';
import { clearAll, usedBytes } from '../lib/storage';
import { totalStoredBytes } from '../lib/blobStore';
import { usePageMeta } from '../lib/hooks';
import { parseHashQuery } from '../lib/router';
import type { ReaderThemeKey } from '../lib/uiTypes';
import { docsOwnedBy, NO_OWNER } from '../lib/owner';
import type { Teacher } from '../lib/types';

type Tab = 'profil' | 'tampilan' | 'guru' | 'data' | 'privasi';

export function Pengaturan({ navigate }: { navigate: (path: string) => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  usePageMeta('Pengaturan — ADM PKKS', 'Atur profil sekolah, tampilan baca, daftar guru, dan cadangan data arsip.');

  const TABS: readonly Tab[] = ['profil', 'tampilan', 'guru', 'data', 'privasi'];
  const initialTab = (): Tab => {
    const wanted = parseHashQuery().tab;
    return (TABS as readonly string[]).includes(wanted ?? '') ? (wanted as Tab) : 'profil';
  };
  const [tab, setTab] = useState<Tab>(initialTab);
  const [profile, setProfile] = useState({ ...DEFAULT_PROFILE, ...state.profile });
  const [teacherDraft, setTeacherDraft] = useState({ name: '', nip: '', subject: '', role: 'Guru' });
  const [resetOpen, setResetOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [storageUsed, setStorageUsed] = useState<number | null>(null);
  const [teacherToDelete, setTeacherToDelete] = useState<Teacher | null>(null);
  const [reassignTo, setReassignTo] = useState('');

  const docCountByTeacher = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of state.docs) {
      if (!doc.teacherId) continue;
      counts.set(doc.teacherId, (counts.get(doc.teacherId) ?? 0) + 1);
    }
    return counts;
  }, [state.docs]);
  const unownedCount = useMemo(() => state.docs.filter((d) => !d.teacherId).length, [state.docs]);
  const importRef = useRef<HTMLInputElement | null>(null);

  const refreshStorage = () => {
    totalStoredBytes().then(setStorageUsed).catch(() => setStorageUsed(0));
  };

  const exportData = () => {
    const payload = { ...state, exportedAt: new Date().toISOString(), app: 'ADM PKKS' };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `adm-pkks-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success('Cadangan arsip diunduh.');
  };

  const importData = async (file: File) => {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isAppState(parsed)) throw new Error('Berkas bukan cadangan ADM PKKS yang valid.');
      actions.replaceState(migrate(parsed));
      toast.success('Cadangan berhasil dipulihkan.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memulihkan cadangan.');
    }
  };

  return (
    <div className="page settings-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Pengaturan</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Atur arsip Anda
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 620 }}>
            Sesuaikan identitas sekolah, kenyamanan membaca, daftar guru, serta kelola cadangan data.
          </p>
        </div>
      </div>

      <div className="settings-tabs" role="tablist" aria-label="Bagian pengaturan">
        {(
          [
            ['profil', 'school', 'Profil sekolah'],
            ['tampilan', 'book', 'Tampilan baca'],
            ['guru', 'users', 'Guru'],
            ['data', 'database', 'Data & cadangan'],
            ['privasi', 'shield', 'Privasi'],
          ] as const
        ).map(([value, icon, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'chip is-active' : 'chip'}
            onClick={() => {
              setTab(value);
              if (value === 'data') refreshStorage();
              // Keep the URL shareable: #/pengaturan?tab=guru
              const next = `#/pengaturan?tab=${value}`;
              if (window.location.hash !== next) window.history.replaceState(null, '', next);
            }}
          >
            <Icon name={icon} size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'profil' && (
        <section className="panel">
          <h2 className="h3" style={{ marginBottom: 12 }}>
            Identitas satuan pendidikan
          </h2>
          <div className="form-grid">
            <label className="field">
              <span className="label">Nama sekolah</span>
              <input
                className="input"
                value={profile.schoolName}
                onChange={(e) => setProfile({ ...profile, schoolName: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="label">NPSN</span>
              <input
                className="input"
                value={profile.npsn}
                onChange={(e) => setProfile({ ...profile, npsn: e.target.value.replace(/\D/g, '').slice(0, 12) })}
                inputMode="numeric"
              />
            </label>
            <label className="field">
              <span className="label">Kepala sekolah</span>
              <input
                className="input"
                value={profile.kepalaSekolah}
                onChange={(e) => setProfile({ ...profile, kepalaSekolah: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="label">Pengawas sekolah</span>
              <input
                className="input"
                value={profile.pengawas}
                onChange={(e) => setProfile({ ...profile, pengawas: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="label">Tahun ajaran</span>
              <input
                className="input"
                value={profile.tahunAjaran}
                onChange={(e) => setProfile({ ...profile, tahunAjaran: e.target.value })}
                placeholder="2025/2026"
              />
            </label>
            <label className="field">
              <span className="label">Kabupaten / kota</span>
              <input
                className="input"
                value={profile.kota}
                onChange={(e) => setProfile({ ...profile, kota: e.target.value })}
              />
            </label>
          </div>
          <label className="field" style={{ marginTop: 14 }}>
            <span className="label">Alamat publik website (untuk kode QR)</span>
            <input
              className="input"
              type="url"
              value={state.settings.publicBaseUrl}
              onChange={(e) => actions.updateSettings({ publicBaseUrl: e.target.value })}
              onBlur={(e) => {
                const raw = e.target.value.trim();
                if (!raw) return;
                const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
                if (normalized !== raw) actions.updateSettings({ publicBaseUrl: normalized });
              }}
              placeholder="https://adm-pkks.vercel.app"
              inputMode="url"
            />
            <span className="hint">
              Kosongkan untuk memakai alamat website ini{typeof window !== 'undefined' ? ` (${window.location.origin})` : ''}.
            </span>
          </label>
          <div className="row" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (!profile.schoolName.trim()) {
                  toast.error('Nama sekolah tidak boleh kosong.');
                  return;
                }
                actions.updateProfile(profile);
                // The identity is also mirrored per device, and travels inside
                // QR/share links so another phone never sees an empty setup.
                rememberIdentity({ ...state, profile } as typeof state);
                toast.success('Profil sekolah diperbarui.');
              }}
            >
              <Icon name="check" size={15} /> Simpan profil
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setProfile({ ...DEFAULT_PROFILE });
                toast.toast('Formulir diisi ulang ke nilai awal. Tekan Simpan untuk menerapkan.');
              }}
            >
              <Icon name="refresh" size={14} /> Isi ulang
            </button>
          </div>
        </section>
      )}

      {tab === 'tampilan' && (
        <section className="panel">
          <h2 className="h3" style={{ marginBottom: 4 }}>
            Kenyamanan membaca
          </h2>
          <p className="tiny" style={{ marginBottom: 16 }}>
            Pengaturan ini berlaku untuk seluruh dokumen yang Anda buka.
          </p>

          <div className="setting-row">
            <div>
              <strong>Tema antarmuka</strong>
              <p className="tiny">Warna aplikasi secara keseluruhan.</p>
            </div>
            <div className="segmented segmented-sm" role="group" aria-label="Tema antarmuka">
              {(
                [
                  ['system', 'Ikuti sistem'],
                  ['light', 'Terang'],
                  ['dark', 'Gelap'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={state.settings.theme === value}
                  className={state.settings.theme === value ? 'is-active' : ''}
                  onClick={() => actions.updateSettings({ theme: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div>
              <strong>Tema halaman baca</strong>
              <p className="tiny">Warna kertas dalam mode buku.</p>
            </div>
            <div className="theme-picker">
              {(['kertas', 'terang', 'gelap', 'senja'] as ReaderThemeKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`theme-swatch swatch-${t}${state.settings.readerTheme === t ? ' is-active' : ''}`}
                  aria-pressed={state.settings.readerTheme === t}
                  onClick={() => actions.updateSettings({ readerTheme: t })}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div>
              <strong>Ukuran huruf</strong>
              <p className="tiny">Perbesar teks agar lebih mudah dibaca.</p>
            </div>
            <div className="row-tight">
              <button
                type="button"
                className="icon-btn"
                aria-label="Perkecil huruf"
                onClick={() => actions.updateSettings({ fontScale: Math.max(0.85, +(state.settings.fontScale - 0.05).toFixed(2)) })}
              >
                <Icon name="zoomOut" size={16} />
              </button>
              <span className="mono" style={{ minWidth: 46, textAlign: 'center' }}>
                {Math.round(state.settings.fontScale * 100)}%
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Perbesar huruf"
                onClick={() => actions.updateSettings({ fontScale: Math.min(1.4, +(state.settings.fontScale + 0.05).toFixed(2)) })}
              >
                <Icon name="zoomIn" size={16} />
              </button>
              <button type="button" className="btn btn-sm" onClick={() => actions.updateSettings({ fontScale: 1 })}>
                Reset
              </button>
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div>
              <strong>Tampilan halaman</strong>
              <p className="tiny">Satu atau dua halaman berdampingan (layar lebar).</p>
            </div>
            <div className="segmented segmented-sm">
              {(
                [
                  ['single', 'Satu halaman'],
                  ['spread', 'Dua halaman'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={state.settings.pageMode === value}
                  className={state.settings.pageMode === value ? 'is-active' : ''}
                  onClick={() => actions.updateSettings({ pageMode: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div>
              <strong>Kurangi animasi</strong>
              <p className="tiny">Matikan transisi dan efek gerak.</p>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={state.settings.reduceMotion}
                onChange={(e) => actions.updateSettings({ reduceMotion: e.target.checked })}
              />
              <span className="track" />
              {state.settings.reduceMotion ? 'Aktif' : 'Nonaktif'}
            </label>
          </div>
        </section>
      )}

      {tab === 'guru' && (
        <section className="panel">
          <h2 className="h3" style={{ marginBottom: 4 }}>
            Daftar guru
          </h2>
          <p className="tiny" style={{ marginBottom: 14 }}>
            Nama guru dipakai sebagai pemilik dokumen dan filter di arsip.
            {unownedCount > 0 && (
              <>
                {' '}
                <strong>{unownedCount} dokumen</strong> saat ini {NO_OWNER.toLowerCase()}.
              </>
            )}
          </p>

          <ul className="teacher-list">
            {state.teachers.map((t) => (
              <li key={t.id}>
                <span className="avatar">
                  {t.name
                    .replace(/(Dr[s]?\.|M\.Pd\.|S\.Pd\.|S\.Kom\.|Dra\.)/g, '')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{t.name}</strong>
                  <small>
                    {t.role} · {t.subject} {t.nip ? `· NIP ${t.nip}` : ''}
                  </small>
                  <small className="teacher-docs">
                    {docCountByTeacher.get(t.id) ?? 0} dokumen
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label={`Hapus ${t.name}`}
                  title={`Hapus ${t.name}`}
                  onClick={() => {
                    setReassignTo('');
                    setTeacherToDelete(t);
                  }}
                >
                  <Icon name="trash" size={14} />
                </button>
              </li>
            ))}
          </ul>

          <h3 className="label" style={{ marginTop: 18, marginBottom: 8 }}>
            Tambah guru
          </h3>
          <div className="form-grid">
            <label className="field">
              <span className="label">Nama lengkap & gelar</span>
              <input
                className="input"
                value={teacherDraft.name}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, name: e.target.value })}
                placeholder="Nama, S.Pd."
              />
            </label>
            <label className="field">
              <span className="label">NIP</span>
              <input
                className="input"
                value={teacherDraft.nip}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, nip: e.target.value })}
                placeholder="19xxxxxxxxxxxxxx"
                inputMode="numeric"
              />
            </label>
            <label className="field">
              <span className="label">Mata pelajaran</span>
              <input
                className="input"
                value={teacherDraft.subject}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, subject: e.target.value })}
                placeholder="Bahasa Indonesia"
              />
            </label>
            <label className="field">
              <span className="label">Jabatan</span>
              <input
                className="input"
                value={teacherDraft.role}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, role: e.target.value })}
                placeholder="Guru Ahli Muda"
              />
            </label>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 14 }}
            onClick={() => {
              if (teacherDraft.name.trim().length < 3) {
                toast.error('Nama guru minimal 3 karakter.');
                return;
              }
              actions.addTeacher({
                name: teacherDraft.name.trim(),
                nip: teacherDraft.nip.trim(),
                subject: teacherDraft.subject.trim() || 'Umum',
                role: teacherDraft.role.trim() || 'Guru',
              });
              setTeacherDraft({ name: '', nip: '', subject: '', role: 'Guru' });
              toast.success('Guru ditambahkan.');
            }}
          >
            <Icon name="plus" size={15} /> Tambah guru
          </button>
        </section>
      )}

      <Modal
        open={Boolean(teacherToDelete)}
        title={`Hapus ${teacherToDelete?.name ?? 'guru'}?`}
        description="Guru akan dihapus dari daftar. Dokumen yang dimilikinya tetap tersimpan di arsip."
        onClose={() => setTeacherToDelete(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setTeacherToDelete(null)}>
              Batal
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                const teacher = teacherToDelete;
                if (!teacher) return;
                const owned = docsOwnedBy(state.docs, teacher.id).map((d) => ({ id: d.id, teacherId: d.teacherId }));
                actions.removeTeacher(teacher.id, reassignTo ? { reassignTo } : undefined);
                setTeacherToDelete(null);
                toast.success(
                  owned.length > 0
                    ? `${owned.length} dokumen dipindahkan/dilepas dari ${teacher.name}.`
                    : 'Guru dihapus dari daftar.',
                  {
                    label: 'Urungkan',
                    onClick: () => {
                      actions.restoreTeacher(teacher, owned);
                      toast.toast('Guru dan keterkaitan dokumen dipulihkan.');
                    },
                  },
                );
              }}
            >
              <Icon name="trash" size={15} /> Hapus guru
            </button>
          </>
        }
      >
        {(() => {
          const owned = teacherToDelete ? docsOwnedBy(state.docs, teacherToDelete.id) : [];
          if (owned.length === 0) {
            return (
              <p className="lede" style={{ fontSize: 14 }}>
                Guru ini belum memiliki dokumen. Penghapusan tidak memengaruhi arsip.
              </p>
            );
          }
          const others = state.teachers.filter((t) => t.id !== teacherToDelete?.id);
          return (
            <>
              <p className="lede" style={{ fontSize: 14 }}>
                <strong>{owned.length} dokumen</strong> masih tercatat milik guru ini. Pilih apa yang terjadi pada
                dokumen tersebut:
              </p>
              <label className="field" style={{ marginTop: 12 }}>
                <span className="label">Pindahkan dokumen ke</span>
                <select className="select" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
                  <option value="">Biarkan tanpa pemilik (nama guru tetap tampil)</option>
                  {others.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <span className="hint">
                  {reassignTo
                    ? 'Semua dokumen guru ini akan menjadi milik guru yang dipilih.'
                    : 'Nama guru tetap tersimpan sebagai keterangan pemilik dokumen.'}
                </span>
              </label>
            </>
          );
        })()}
      </Modal>

      {tab === 'data' && (
        <section className="panel">
          <h2 className="h3" style={{ marginBottom: 4 }}>
            Data &amp; cadangan
          </h2>
          <p className="tiny" style={{ marginBottom: 16 }}>
            Data tersimpan di peramban perangkat ini. Aktifkan “Arsip bersama” di bawah agar pengawas dan guru lain
            melihat arsip sekolah yang sama saat membuka tautannya. Unduh cadangan berkala sebagai pengaman tambahan.
          </p>

          <div className="data-grid">
            <div className="tile">
              <Icon name="database" size={18} />
              <div>
                <strong>{state.docs.length} dokumen</strong>
                <small>Metadata arsip</small>
              </div>
            </div>
            <div className="tile">
              <Icon name="file" size={18} />
              <div>
                <strong>{formatBytes(usedBytes())}</strong>
                <small>Penyimpanan pengaturan</small>
              </div>
            </div>
            <div className="tile">
              <Icon name="archive" size={18} />
              <div>
                <strong>{storageUsed === null ? '…' : formatBytes(storageUsed)}</strong>
                <small>Berkas lokal (IndexedDB)</small>
              </div>
            </div>
          </div>

          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={exportData}>
              <Icon name="download" size={14} /> Unduh cadangan (JSON)
            </button>
            <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
              <Icon name="upload" size={14} /> Pulihkan cadangan
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              aria-label="Pilih berkas cadangan JSON"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importData(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                actions.restoreSamples();
                toast.success('Dokumen contoh dipulihkan.');
              }}
            >
              <Icon name="refresh" size={14} /> Pulihkan contoh
            </button>
          </div>

          <hr className="divider" style={{ marginBlock: 18 }} />

          <h3 className="label" style={{ marginBottom: 8 }}>
            Zona hati-hati
          </h3>
          <div className="row">
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setResetOpen(true)}>
              <Icon name="refresh" size={14} /> Atur ulang ke awal
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setWipeOpen(true)}>
              <Icon name="trash" size={14} /> Hapus semua data
            </button>
          </div>
          <p className="tiny" style={{ marginTop: 8 }}>
            “Atur ulang” mengembalikan arsip contoh dan profil default. Berkas asli di Google Drive tidak terpengaruh.
          </p>
        </section>
      )}

      {tab === 'data' && <CloudSyncPanel />}


      {tab === 'privasi' && (
        <section className="panel">
          <h2 className="h3" style={{ marginBottom: 10 }}>
            Privasi &amp; keamanan
          </h2>
          <ul className="privacy-list">
            <li>
              <Icon name="lock" size={16} />
              <div>
                <strong>Tanpa server aplikasi</strong>
                <p className="tiny">
                  Website ini berjalan di peramban Anda. Data hanya dikirim keluar bila Anda sendiri mengaktifkan
                  “Arsip bersama”: arsip lalu disimpan ke Drive atau database sekolah yang Anda tentukan, supaya
                  pengawas dan guru lain melihat data yang sama.
                </p>
              </div>
            </li>
            <li>
              <Icon name="drive" size={16} />
              <div>
                <strong>Drive tetap milik sekolah</strong>
                <p className="tiny">
                  Website hanya membaca daftar berkas dari folder yang Anda tunjuk dan menampilkan pratinjau Google.
                  Tidak ada berkas yang disalin ke tempat lain.
                </p>
              </div>
            </li>
            <li>
              <Icon name="key" size={16} />
              <div>
                <strong>Kunci akses tersimpan lokal</strong>
                <p className="tiny">
                  API key dan Client ID disimpan di localStorage peramban. Gunakan perangkat pribadi dan hapus data
                  jika memakai komputer bersama.
                </p>
              </div>
            </li>
            <li>
              <Icon name="scan" size={16} />
              <div>
                <strong>Kamera hanya saat diminta</strong>
                <p className="tiny">Kamera aktif hanya ketika Anda menekan tombol pindai, dan gambar diproses di perangkat.</p>
              </div>
            </li>
          </ul>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('#/tentang')}>
              <Icon name="info" size={14} /> Tentang aplikasi
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                try {
                  clearAll();
                  toast.success('Data lokal dibersihkan.');
                  window.setTimeout(() => window.location.reload(), 600);
                } catch {
                  toast.error('Gagal membersihkan data.');
                }
              }}
            >
              <Icon name="trash" size={14} /> Bersihkan penyimpanan lokal
            </button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={resetOpen}
        title="Atur ulang aplikasi?"
        message="Seluruh perubahan Anda akan diganti dengan arsip contoh dan profil awal. Unduh cadangan terlebih dahulu jika perlu."
        confirmLabel="Atur ulang"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          actions.replaceState({ ...defaultState(), onboarded: true });
          setProfile({ ...DEFAULT_PROFILE });
          setResetOpen(false);
          toast.success('Aplikasi diatur ulang.');
        }}
      />
      <ConfirmDialog
        open={wipeOpen}
        title="Hapus semua data?"
        message="Arsip, guru, dan pengaturan akan dihapus dari perangkat ini. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Hapus semua"
        onCancel={() => setWipeOpen(false)}
        onConfirm={() => {
          clearAll();
          window.location.reload();
        }}
      />
    </div>
  );
}
