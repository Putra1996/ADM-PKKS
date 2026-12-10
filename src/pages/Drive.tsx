import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/ui/Toast';
import { useStore } from '../state/store';
import {
  DriveError,
  drivePreviewUrl,
  driveThumbUrl,
  guessCategoryFromName,
  isFolderMime,
  listDriveFolder,
  mimeLabel,
  normalizeFolderInput,
  driveDocKind,
  type DriveApiFile,
} from '../lib/drive';
import { requestDriveToken, revokeToken } from '../lib/googleAuth';
import { CATEGORIES, PERIODE_OPTIONS, type Category, type DocumentItem } from '../lib/types';
import { formatBytes, formatRelative } from '../lib/format';
import { usePageMeta } from '../lib/hooks';

type Step = 'pengaturan' | 'jelajah';

/** Sentinel for "detect the category from the file name". */
const AUTO_CATEGORY = 'otomatis';

export function Drive({ navigate, onOpenDoc }: { navigate: (path: string) => void; onOpenDoc: (id: string) => void }) {
  const { state, actions, newId } = useStore();
  const toast = useToast();
  usePageMeta('Google Drive — ADM PKKS', 'Hubungkan folder Google Drive sekolah dan tampilkan dokumennya di arsip PKKS.');

  const [step, setStep] = useState<Step>(state.drive.folderId ? 'jelajah' : 'pengaturan');
  const [clientId, setClientId] = useState(state.drive.clientId);
  const [apiKey, setApiKey] = useState(state.drive.apiKey);
  const [folderInput, setFolderInput] = useState(state.drive.folderUrl || state.drive.folderId);
  const [token, setToken] = useState<{ accessToken: string; expiresAt: number } | null>(null);
  const [files, setFiles] = useState<DriveApiFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<string>(AUTO_CATEGORY);
  const [periode, setPeriode] = useState<string>(PERIODE_OPTIONS[0]);
  const [configError, setConfigError] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const connected = Boolean(token) && token!.expiresAt > Date.now();
  const usingApiKey = !token && Boolean(state.drive.apiKey);

  const customFolderId = useMemo(() => {
    const parsed = normalizeFolderInput(folderInput);
    return parsed?.folderId ?? '';
  }, [folderInput]);

  // Load the saved folder as soon as the explorer opens, on connect, and after
  // saving a new folder. Guarded by the abort controller inside `loadFiles`.
  const loadRef = useRef(loadFiles);
  loadRef.current = loadFiles;
  useEffect(() => {
    if (step !== 'jelajah') return;
    if (!state.drive.folderId) return;
    void loadRef.current();
  }, [step, state.drive.folderId, state.drive.apiKey, token]);

  const saveConfig = () => {
    setConfigError('');
    if (!folderInput.trim()) {
      setConfigError('Tempel tautan atau ID folder Drive terlebih dahulu.');
      return;
    }
    const parsed = normalizeFolderInput(folderInput);
    if (!parsed) {
      setConfigError('Tautan folder tidak dikenali. Gunakan format https://drive.google.com/drive/folders/FOLDER_ID');
      return;
    }
    if (!apiKey.trim() && !clientId.trim()) {
      setConfigError('Isi API key (untuk folder publik) atau Client ID (untuk akun Google).');
      return;
    }
    actions.updateDrive({
      clientId: clientId.trim(),
      apiKey: apiKey.trim(),
      folderId: parsed.folderId,
      folderUrl: parsed.folderUrl,
      connectedEmail: state.drive.connectedEmail,
    });
    setStep('jelajah');
    toast.success('Folder Drive disimpan.');
  };

  const connectGoogle = async () => {
    try {
      const result = await requestDriveToken(clientId || state.drive.clientId);
      setToken(result);
      actions.updateDrive({ connectedAt: new Date().toISOString() });
      toast.success('Akun Google terhubung. Memuat berkas…');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.');
    }
  };

  const disconnectGoogle = () => {
    if (token) revokeToken(token.accessToken);
    setToken(null);
    setFiles([]);
    toast.toast('Koneksi Google dilepas.');
  };

  async function loadFiles() {
    const folderId = state.drive.folderId || customFolderId;
    if (!folderId) return;
    setLoading(true);
    setError('');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await listDriveFolder({
        folderId,
        apiKey: apiKey || state.drive.apiKey,
        accessToken: token?.accessToken,
        signal: controller.signal,
        pageSize: 200,
      });
      setFiles(result.files);
      if (result.files.length === 0) {
        setError('Folder ini kosong atau tidak dapat dibaca dengan izin saat ini.');
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') return;
      if (err instanceof DriveError) {
        setError(err.message);
        if (err.code === 'network') {
          toast.error('Gagal menghubungi Drive. Periksa koneksi internet.');
        }
      } else {
        setError('Terjadi kesalahan saat memuat folder Drive.');
      }
    } finally {
      setLoading(false);
    }
  }

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const importSelected = () => {
    const chosen = files.filter((f) => selected.has(f.id) && !isFolderMime(f.mimeType));
    if (chosen.length === 0) {
      toast.error('Pilih setidaknya satu berkas untuk diimpor.');
      return;
    }
    const existing = new Set(state.docs.map((d) => d.driveFileId).filter(Boolean));
    const autoCategory = category === AUTO_CATEGORY;
    const docs: DocumentItem[] = chosen
      .filter((f) => !existing.has(f.id))
      .map((f) => {
        const id = newId('doc');
        const kind = driveDocKind(f.mimeType, f.name);
        return {
          id,
          title: f.name.replace(/\.[^.]+$/, ''),
          category: (autoCategory ? guessCategoryFromName(f.name) : category) as Category,
          kind,
          description: `Berkas Google Drive · ${mimeLabel(f.mimeType)}${f.size ? ` · ${formatBytes(Number(f.size))}` : ''}`,
          tags: ['drive', mimeLabel(f.mimeType).toLowerCase()],
          teacherId: state.teachers[0]?.id ?? '',
          periode,
          source: 'drive',
          driveFileId: f.id,
          url: drivePreviewUrl(f.id),
          mimeType: f.mimeType,
          fileName: f.name,
          sizeLabel: f.size ? formatBytes(Number(f.size)) : 'Di Google Drive',
          createdAt: f.modifiedTime ?? new Date().toISOString(),
          updatedAt: f.modifiedTime ?? new Date().toISOString(),
          favorite: false,
          pinned: false,
          views: 0,
        };
      });

    const skipped = chosen.length - docs.length;
    if (docs.length === 0) {
      toast.toast('Semua berkas yang dipilih sudah ada di arsip.');
      return;
    }
    actions.addDocs(docs);
    setSelected(new Set());
    toast.success(
      `${docs.length} dokumen diimpor${skipped > 0 ? `, ${skipped} dilewati karena sudah ada` : ''}.`,
      { label: 'Lihat arsip', onClick: () => navigate('#/arsip') },
    );
  };

  const folders = files.filter((f) => isFolderMime(f.mimeType));
  const documents = files.filter((f) => !isFolderMime(f.mimeType));

  return (
    <div className="page drive-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Integrasi</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Google Drive
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 640 }}>
            Hubungkan folder Drive sekolah agar dokumen PKKS bisa ditampilkan, dicari, dan dibaca langsung di website.
            Agar pengunjung bisa membukanya tanpa login, folder/berkas harus dibagikan “Siapa saja yang memiliki link — Pelihat”.
          </p>
        </div>
        <div className="row-tight">
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowGuide((v) => !v)}>
            <Icon name="help" size={15} /> Panduan
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setStep('pengaturan')}>
            <Icon name="settings" size={15} /> Pengaturan
          </button>
        </div>
      </div>

      <div className="panel" role="note" style={{ marginTop: 14, display: 'flex', alignItems: 'flex-start', gap: 10, padding: 14, color: 'var(--muted)' }}>
        <Icon name="info" size={16} />
        <span>Folder privat hanya terlihat oleh akun yang terhubung. Untuk HP pengawas mode tamu, ubah akses folder Drive menjadi <strong>Siapa saja yang memiliki link — Pelihat</strong>. Berkas unggahan baru dari formulir akan otomatis dibagikan baca-saja.</span>
      </div>

      {showGuide && (
        <div className="panel guide-panel" style={{ marginTop: 18 }}>
          <h2 className="h3">Cara menghubungkan Drive (5 langkah)</h2>
          <ol className="steps">
            <li>
              <strong>Bagikan folder.</strong> Di Drive, klik kanan folder → Bagikan → ubah akses menjadi “Siapa saja
              yang memiliki link” (Pelihat).
            </li>
            <li>
              <strong>Ambil API key.</strong> Buka Google Cloud Console → APIs &amp; Services → Credentials → Create
              API key → aktifkan “Google Drive API” pada Library. Memakai akun belajar.id? Lihat berkas
              <span className="mono"> docs/api-google-drive-akun-belajar-id.md</span> di repositori — akun
              sekolah sering diblokir admin domain untuk membuka Cloud Console.
            </li>
            <li>
              <strong>Tempel tautan folder.</strong> Salin tautan folder (https://drive.google.com/drive/folders/…)
              lalu tempel di kolom di bawah.
            </li>
            <li>
              <strong>Opsional — akun Google.</strong> Untuk folder privat, buat OAuth Client ID (Web application),
              tambahkan alamat website ini ke “Authorized JavaScript origins”, lalu tekan Hubungkan akun.
            </li>
            <li>
              <strong>Impor.</strong> Pilih berkas dari daftar dan tekan “Impor ke arsip”. Tautan pratinjau dibuat
              otomatis.
            </li>
          </ol>
          <p className="tiny">
            <Icon name="shield" size={12} /> API key dan Client ID hanya disimpan di peramban Anda (localStorage), tidak
            dikirim ke server mana pun selain Google.
          </p>
        </div>
      )}

      <div className="drive-steps" role="tablist" aria-label="Langkah integrasi">
        <button
          type="button"
          role="tab"
          aria-selected={step === 'pengaturan'}
          className={step === 'pengaturan' ? 'drive-step is-active' : 'drive-step'}
          onClick={() => setStep('pengaturan')}
        >
          <span className="step-num">1</span>
          <span>
            <strong>Pengaturan folder</strong>
            <small>API key / akun Google &amp; tautan folder</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={step === 'jelajah'}
          className={step === 'jelajah' ? 'drive-step is-active' : 'drive-step'}
          onClick={() => setStep('jelajah')}
        >
          <span className="step-num">2</span>
          <span>
            <strong>Pilih &amp; impor</strong>
            <small>Telusuri berkas lalu tambahkan ke arsip</small>
          </span>
        </button>
      </div>

      {step === 'pengaturan' ? (
        <div className="drive-config-grid">
          <section className="panel">
            <h2 className="h3" style={{ marginBottom: 4 }}>
              Koneksi Drive
            </h2>
            <p className="tiny" style={{ marginBottom: 14 }}>
              Cukup salah satu: API key untuk folder publik, atau Client ID untuk akun Google.
            </p>

            <label className="field" style={{ marginBottom: 12 }}>
              <span className="label">API key Google Drive</span>
              <input
                className="input"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIza…"
                autoComplete="off"
                spellCheck={false}
              />
              <span className="hint">Dipakai untuk membaca folder yang dibagikan publik.</span>
            </label>

            <label className="field" style={{ marginBottom: 12 }}>
              <span className="label">OAuth Client ID (opsional)</span>
              <input
                className="input"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="1234567890-abc.apps.googleusercontent.com"
                autoComplete="off"
                spellCheck={false}
              />
              <span className="hint">Untuk folder privat milik akun sekolah.</span>
            </label>

            <div className="row" style={{ marginBottom: 14 }}>
              {connected ? (
                <button type="button" className="btn btn-sm btn-danger" onClick={disconnectGoogle}>
                  <Icon name="logout" size={14} /> Lepas akun
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={connectGoogle}
                  disabled={!(clientId || state.drive.clientId)}
                >
                  <Icon name="user" size={14} /> Hubungkan akun Google
                </button>
              )}
              {connected && (
                <span className="badge badge-success">
                  <Icon name="check" size={11} /> Terhubung
                </span>
              )}
            </div>

            <label className="field" style={{ marginBottom: 12 }}>
              <span className="label">Tautan / ID folder Drive</span>
              <input
                className="input"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/FOLDER_ID"
              />
              {customFolderId && (
                <span className="hint">
                  ID folder terdeteksi: <span className="mono">{customFolderId}</span>
                </span>
              )}
            </label>

            {configError && (
              <p className="error-text" style={{ marginBottom: 10 }}>
                <Icon name="alert" size={13} /> {configError}
              </p>
            )}

            <button type="button" className="btn btn-primary" onClick={saveConfig}>
              <Icon name="check" size={15} /> Simpan &amp; lanjut
            </button>
          </section>

          <aside className="panel drive-status">
            <h2 className="h3" style={{ marginBottom: 10 }}>
              Status koneksi
            </h2>
            <ul className="status-list">
              <li>
                <Icon name={state.drive.apiKey ? 'check' : 'close'} size={15} className={state.drive.apiKey ? 'ok' : 'off'} />
                API key {state.drive.apiKey ? 'tersimpan' : 'belum diisi'}
              </li>
              <li>
                <Icon name={state.drive.clientId ? 'check' : 'close'} size={15} className={state.drive.clientId ? 'ok' : 'off'} />
                Client ID {state.drive.clientId ? 'tersimpan' : 'belum diisi'}
              </li>
              <li>
                <Icon name={state.drive.folderId ? 'check' : 'close'} size={15} className={state.drive.folderId ? 'ok' : 'off'} />
                Folder {state.drive.folderId ? 'terhubung' : 'belum dipilih'}
              </li>
              <li>
                <Icon name={connected ? 'check' : 'info'} size={15} className={connected ? 'ok' : 'off'} />
                Akun Google {connected ? 'aktif' : 'opsional'}
              </li>
            </ul>
            <hr className="divider" style={{ marginBlock: 14 }} />
            <h3 className="label" style={{ marginBottom: 8 }}>
              Yang perlu disiapkan
            </h3>
            <ol className="mini-steps">
              <li>Drive API aktif di Google Cloud</li>
              <li>Folder dibagikan “Siapa saja dengan link”</li>
              <li>Alamat situs ini terdaftar di Authorized origins (untuk OAuth)</li>
            </ol>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowGuide(true)}>
              <Icon name="help" size={14} /> Baca panduan lengkap
            </button>
          </aside>
        </div>
      ) : (
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="spread" style={{ marginBottom: 14 }}>
            <div>
              <h2 className="h3">Berkas di folder</h2>
              <p className="tiny">
                {state.drive.folderUrl ? (
                  <a href={state.drive.folderUrl} target="_blank" rel="noreferrer noopener">
                    {state.drive.folderUrl.replace('https://drive.google.com/drive/folders/', 'Folder ')}
                    <Icon name="external" size={11} />
                  </a>
                ) : (
                  'Belum ada folder terhubung'
                )}
              </p>
            </div>
            <div className="row-tight">
              <button type="button" className="btn btn-sm" onClick={() => void loadFiles()} disabled={loading || !state.drive.folderId}>
                <Icon name="refresh" size={14} /> {loading ? 'Memuat…' : 'Muat ulang'}
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={importSelected} disabled={selected.size === 0}>
                <Icon name="download" size={14} /> Impor {selected.size > 0 ? `(${selected.size})` : ''}
              </button>
            </div>
          </div>

          <div className="row" style={{ marginBottom: 14 }}>
            <label className="field" style={{ minWidth: 200 }}>
              <span className="label">Periode untuk berkas impor</span>
              <select className="select" value={periode} onChange={(e) => setPeriode(e.target.value)}>
                {PERIODE_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ minWidth: 200 }}>
              <span className="label">Kategori default</span>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value={AUTO_CATEGORY}>Otomatis dari nama berkas</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="hint">
                {category === AUTO_CATEGORY
                  ? 'Kategori ditebak dari nama berkas (mis. “laporan” → Dokumen Akuntabilitas).'
                  : `Semua berkas yang diimpor masuk ke kategori “${category}”.`}
              </span>
            </label>
          </div>

          {error && (
            <div className="drive-alert" role="alert">
              <Icon name="alert" size={18} />
              <div>
                <strong>Folder tidak dapat dibaca</strong>
                <p className="tiny">{error}</p>
                <ol className="mini-steps">
                  <li>Pastikan folder dibagikan “Siapa saja yang memiliki link”.</li>
                  <li>Pastikan Google Drive API aktif dan API key benar.</li>
                  <li>Untuk folder privat, hubungkan akun Google terlebih dahulu.</li>
                </ol>
              </div>
            </div>
          )}

          {loading && (
            <div className="drive-files">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="drive-file skeleton-row">
                  <div className="skeleton" style={{ width: 44, height: 44, borderRadius: 10 }} />
                  <div style={{ flex: 1, display: 'grid', gap: 8 }}>
                    <div className="skeleton" style={{ height: 12, width: '55%' }} />
                    <div className="skeleton" style={{ height: 10, width: '30%' }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && !error && files.length === 0 && (
            <div className="empty">
              <span className="empty-icon">
                <Icon name="drive" size={22} />
              </span>
              <strong>Belum ada berkas dimuat</strong>
              <p className="tiny">Tekan “Muat ulang” untuk membaca isi folder, atau periksa pengaturan folder.</p>
            </div>
          )}

          {!loading && files.length > 0 && (
            <>
              <div className="spread" style={{ marginBottom: 8 }}>
                <p className="tiny">
                  {documents.length} berkas · {folders.length} subfolder
                  {usingApiKey && ' · dibaca dengan API key'}
                </p>
                <div className="row-tight">
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setSelected(new Set(documents.map((d) => d.id)))}
                  >
                    Pilih semua
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>
                    Kosongkan
                  </button>
                </div>
              </div>
              <ul className="drive-files">
                {documents.map((f) => {
                  const checked = selected.has(f.id);
                  const existing = state.docs.some((d) => d.driveFileId === f.id);
                  return (
                    <li key={f.id} className={`drive-file${checked ? ' is-selected' : ''}`}>
                      <label className="drive-file-main">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(f.id)}
                          aria-label={`Pilih ${f.name}`}
                          disabled={existing}
                        />
                        <span className="drive-thumb">
                          {f.mimeType.startsWith('image/') ? (
                            <img
                              src={driveThumbUrl(f.id, 120)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              width={44}
                              height={44}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <Icon name={f.mimeType === 'application/pdf' ? 'filePdf' : 'file'} size={20} />
                          )}
                        </span>
                        <span className="drive-file-text">
                          <strong>{f.name}</strong>
                          <small>
                            {mimeLabel(f.mimeType)}
                            {f.size ? ` · ${formatBytes(Number(f.size))}` : ''}
                            {f.modifiedTime ? ` · ${formatRelative(f.modifiedTime)}` : ''}
                            {existing ? ' · sudah diarsip' : ''}
                          </small>
                        </span>
                      </label>
                      <div className="row-tight">
                        <span className="badge badge-outline">{guessCategoryFromName(f.name)}</span>
                        <a
                          className="icon-btn btn-sm"
                          href={`https://drive.google.com/file/d/${f.id}/view`}
                          target="_blank"
                          rel="noreferrer noopener"
                          aria-label={`Buka ${f.name} di Drive`}
                        >
                          <Icon name="external" size={14} />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {selected.size > 0 && (
                <div className="import-bar">
                  <span>
                    <Icon name="check" size={15} /> {selected.size} berkas dipilih
                  </span>
                  <div className="row-tight">
                    <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
                      Batal
                    </button>
                    <button type="button" className="btn btn-sm btn-primary" onClick={importSelected}>
                      <Icon name="download" size={14} /> Impor ke arsip
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {!loading && state.docs.length > 0 && (
            <div className="drive-recent">
              <h3 className="label" style={{ marginBottom: 8 }}>
                Terakhir diimpor dari Drive
              </h3>
              <div className="chip-row">
                {state.docs
                  .filter((d) => d.source === 'drive')
                  .slice(0, 6)
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="chip"
                      onClick={() => {
                        onOpenDoc(d.id);
                      }}
                    >
                      <Icon name="file" size={12} /> {d.title}
                    </button>
                  ))}
                {state.docs.filter((d) => d.source === 'drive').length === 0 && (
                  <span className="tiny">Belum ada dokumen Drive di arsip.</span>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
