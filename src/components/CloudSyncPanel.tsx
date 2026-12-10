import { useState, useSyncExternalStore } from 'react';
import { Icon } from './ui/Icon';
import { useToast } from './ui/Toast';
import { useStore } from '../state/store';
import { useCloudSync } from '../state/useCloudSync';
import { parseDriveLink } from '../lib/drive';
import { formatRelative } from '../lib/format';
import {
  ARCHIVE_FILE_NAME,
  driveArchiveLink,
  ensureDriveArchive,
  storesOf,
  type CloudProvider,
  type StoreConfig,
} from '../lib/cloud';
import { DRIVE_WRITE_SCOPE, requestDriveToken } from '../lib/googleAuth';
import { useCopy } from '../lib/hooks';
import {
  builtinStatus,
  dismissBuiltin,
  restoreBuiltin,
  subscribeBuiltin,
  type BuiltinStatus,
} from '../lib/builtinArchive';

const PROVIDER_LABEL: Record<CloudProvider, string> = {
  none: 'Hanya perangkat ini',
  drive: 'Google Drive (berkas arsip)',
  generic: 'Database / API sendiri',
};

const WORKER_SNIPPET = `// Cloudflare Worker — simpan arsip sekolah di KV.
// KV binding: ARSIP (Workers KV namespace)
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const key = url.searchParams.get('kelas') || 'default';
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Archive-Key',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method === 'GET') {
      const body = await env.ARSIP.get(key);
      return new Response(body || '', {
        status: body ? 200 : 404,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
    if (req.method === 'PUT') {
      if (env.SECRET && req.headers.get('X-Archive-Key') !== env.SECRET) {
        return new Response('forbidden', { status: 403, headers: cors });
      }
      const body = await req.text();
      if (body.length > 4_000_000) return new Response('too large', { status: 413, headers: cors });
      await env.ARSIP.put(key, body);
      return new Response('{"ok":true}', { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    return new Response('method not allowed', { status: 405, headers: cors });
  },
};`;

const PHP_SNIPPET = `<?php
// Simpan sebagai arsip.php di hosting sekolah (PHP 8+, folder writable).
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, PUT, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Archive-Key');
header('Content-Type: application/json');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit; }

$key  = preg_replace('/[^a-z0-9-]/i', '', $_GET['kelas'] ?? 'default');
$file = __DIR__ . "/data/arsip-$key.json";
$secret = 'GANTI-DENGAN-KUNCI-RAHASIA';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  if (!is_file($file)) { http_response_code(404); echo '{}'; exit; }
  readfile($file);
  exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
  if (($_SERVER['HTTP_X_ARCHIVE_KEY'] ?? '') !== $secret) {
    http_response_code(403); echo '{"error":"forbidden"}'; exit;
  }
  @mkdir(__DIR__ . '/data', 0775, true);
  $body = file_get_contents('php://input');
  if (strlen($body) > 4000000) { http_response_code(413); exit; }
  file_put_contents($file, $body, LOCK_EX);
  echo '{"ok":true}';
  exit;
}

http_response_code(405);`;

/**
 * Shared archive settings.
 *
 * Without this the archive lives only in the browser that created it, so a
 * supervisor opening the school link would see sample data. Once a store is
 * configured every visitor reads the same archive.
 */
export function CloudSyncPanel() {
  const { state, actions } = useStore();
  const cloud = useCloudSync();
  const toast = useToast();
  const { copy } = useCopy();

  const [provider, setProvider] = useState<CloudProvider>(cloud.config.provider);
  const [location, setLocation] = useState(cloud.config.location);
  const [key, setKey] = useState(cloud.config.key ?? state.drive.apiKey ?? '');
  const [autoSync, setAutoSync] = useState(Boolean(cloud.config.autoSync));
  const [token, setToken] = useState(cloud.token);
  const [folderId, setFolderId] = useState(cloud.config.folderId ?? '');
  const [busy, setBusy] = useState<'' | 'auth' | 'create' | 'pull' | 'push'>('');
  const initialMirror = cloud.config.mirror;
  const [mirrorOn, setMirrorOn] = useState(Boolean(initialMirror?.location));
  const [mirrorProvider, setMirrorProvider] = useState<CloudProvider>(initialMirror?.provider ?? 'generic');
  const [mirrorLocation, setMirrorLocation] = useState(initialMirror?.location ?? '');
  const [mirrorKey, setMirrorKey] = useState(initialMirror?.key ?? '');
  const [mirrorFolder, setMirrorFolder] = useState(initialMirror?.folderId ?? '');
  const [snippet, setSnippet] = useState<'worker' | 'php'>('worker');
  const builtin = useSyncExternalStore(subscribeBuiltin, builtinStatus, builtinStatus);
  const builtinUsed = builtin.ready && cloud.storeCount === 0;

  const normalizeLocation = (value: string): string => {
    const raw = value.trim();
    if (!raw) return '';
    if (provider === 'drive') {
      // Accept a full Drive link or a bare file id.
      const parsed = parseDriveLink(raw);
      return parsed?.fileId ?? raw;
    }
    return /^https?:\/\//i.test(raw) ? raw : '';
  };

  const normalize = (value: string, forProvider: CloudProvider): string => {
    const raw = value.trim();
    if (!raw) return '';
    if (forProvider === 'drive') return parseDriveLink(raw)?.fileId ?? raw;
    return /^https?:\/\//i.test(raw) ? raw : '';
  };

  /** The optional second store, validated before it is saved. */
  const buildMirror = (): StoreConfig | undefined => {
    if (!mirrorOn) return undefined;
    const target = normalize(mirrorLocation, mirrorProvider);
    if (!target) return undefined;
    return {
      provider: mirrorProvider,
      location: target,
      key: mirrorKey.trim() || undefined,
      folderId: mirrorFolder.trim() || undefined,
    };
  };

  const persist = (nextLocation = location) => {
    const target = normalizeLocation(nextLocation);
    cloud.saveConfig({
      provider,
      location: target,
      key: key.trim() || (provider === 'drive' ? state.drive.apiKey.trim() : '') || undefined,
      folderId: folderId.trim() || undefined,
      autoSync,
      mirror: buildMirror(),
    });
    cloud.saveToken(token);
    return target;
  };

  const save = () => {
    if (mirrorOn && !normalize(mirrorLocation, mirrorProvider)) {
      toast.error('Alamat penyimpanan kedua belum valid.');
      return;
    }
    const target = persist();
    if (provider !== 'none' && !target) {
      toast.error(
        provider === 'drive'
          ? 'ID atau tautan berkas arsip Drive belum valid.'
          : 'Alamat database harus diawali http:// atau https://',
      );
      return;
    }
    setLocation(target);
    toast.success('Penyimpanan bersama disimpan.');
  };

  /** One-click Google Drive setup: authorise, create the file, save the config. */
  const connectDrive = async () => {
    const clientId = state.drive.clientId?.trim();
    if (!clientId) {
      toast.error('Isi OAuth Client ID di menu Drive dulu (sekali saja).');
      return;
    }
    if (!key.trim() && !state.drive.apiKey.trim()) {
      toast.error('Isi API Key Drive agar tautan arsip bisa dibaca pengunjung tanpa login.');
      return;
    }
    setBusy('auth');
    try {
      const result = await requestDriveToken(clientId, DRIVE_WRITE_SCOPE);
      setToken(result.accessToken);
      cloud.saveToken(result.accessToken);
      setBusy('create');
      const created = await ensureDriveArchive(result.accessToken, folderId.trim() || undefined);
      const id = created.id;
      setLocation(id);
      setProvider('drive');
      // Folder tujuan salah/asing: berkas dibuat di folder utama Drive, jadi
      // field folder dikosongkan agar klik berikutnya tidak mengulang galat 404.
      if (created.fellBack) setFolderId('');
      cloud.saveConfig({
        provider: 'drive',
        location: id,
        key: key.trim() || state.drive.apiKey.trim() || undefined,
        folderId: created.fellBack ? undefined : folderId.trim() || undefined,
        autoSync,
      });
      await cloud.push(state);
      toast.success(
        created.fellBack
          ? `Akun terhubung. Arsip dibuat di folder utama Drive dan disimpan. QR lama perlu dibuat ulang agar kunci akses ikut terbawa.`
          : `Akun terhubung. Berkas ${ARCHIVE_FILE_NAME} dibuat dan arsip langsung disimpan. QR lama perlu dibuat ulang agar kunci akses ikut terbawa.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.');
    } finally {
      setBusy('');
    }
  };

  const pullNow = async () => {
    setBusy('pull');
    const remote = await cloud.pull();
    setBusy('');
    if (remote) {
      actions.replaceState(remote);
      toast.success('Arsip sekolah dimuat dari penyimpanan bersama.');
    } else {
      toast.error(cloud.message || 'Gagal memuat arsip bersama.');
    }
  };

  const pushNow = async () => {
    setBusy('push');
    const ok = await cloud.push(state);
    setBusy('');
    toast[ok ? 'success' : 'error'](
      ok ? 'Arsip sekolah disimpan ke penyimpanan bersama.' : cloud.message || 'Gagal menyimpan.',
    );
  };

  const copySnippet = async () => {
    const ok = await copy(snippet === 'worker' ? WORKER_SNIPPET : PHP_SNIPPET);
    toast[ok ? 'success' : 'error'](ok ? 'Kode disalin.' : 'Gagal menyalin kode.');
  };

  return (
    <section className="panel" aria-labelledby="sync-title" style={{ marginTop: 18 }}>
      <h2 className="h3" id="sync-title" style={{ marginBottom: 4 }}>
        Arsip bersama (database)
      </h2>
      <p className="tiny" style={{ marginBottom: 14 }}>
        Arsip sekolah tersimpan online di alamat situs ini, jadi HP pengawas yang membuka tautan sekolah langsung
        melihat arsip yang sama tanpa mengatur apa pun. Ingin memakai Drive atau database sekolah sendiri? Pilih di
        “Jenis penyimpanan” di bawah.
      </p>

      <BuiltinStatusRow
        status={builtin}
        active={builtinUsed}
        onToggle={() => {
          if (builtinUsed) {
            dismissBuiltin();
            toast.toast('Arsip online dimatikan. Data lokal tetap ada.');
          } else {
            restoreBuiltin();
            toast.toast('Arsip online diaktifkan lagi.');
          }
        }}
      />

      <div
        className={`sync-status is-${cloud.connected ? (cloud.status === 'error' ? 'error' : 'ok') : 'off'}`}
        role="status"
      >
        <Icon name={cloud.connected ? 'database' : 'info'} size={15} />
        <div>
          <strong>
            {cloud.storeCount === 0
              ? PROVIDER_LABEL.none
              : cloud.storeCount > 1
                ? `${cloud.storeLabel} (2 salinan)`
                : PROVIDER_LABEL[cloud.config.provider]}
          </strong>
          <p className="tiny">
            {cloud.connected
              ? cloud.message ||
                (cloud.savedAt
                  ? `Terakhir disimpan ${formatRelative(cloud.savedAt)}.`
                  : 'Terhubung. Tekan “Muat dari penyimpanan” untuk mengambil arsip sekolah.')
              : 'Belum terhubung — data hanya tersimpan di perangkat ini.'}
          </p>
        </div>
      </div>

      <div className="form-grid" style={{ marginTop: 14 }}>
        <label className="field">
          <span className="label">Jenis penyimpanan</span>
          <select
            className="select"
            value={provider}
            onChange={(e) => setProvider(e.target.value as CloudProvider)}
            aria-label="Jenis penyimpanan bersama"
          >
            <option value="drive">Google Drive (berkas arsip JSON)</option>
            <option value="generic">Database / API sendiri</option>
            <option value="none">Hanya perangkat ini</option>
          </select>
        </label>

        {provider !== 'none' && (
          <label className="field">
            <span className="label">{provider === 'drive' ? 'ID berkas arsip (terisi otomatis)' : 'Alamat database (HTTPS)'}</span>
            <input
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={
                provider === 'drive'
                  ? 'Tekan “Hubungkan & buat berkas arsip” di bawah'
                  : 'https://arsip.sekolah.sch.id/api/v1/arsip'
              }
              aria-label="Lokasi penyimpanan bersama"
              inputMode="url"
            />
            {provider === 'drive' && location && (
              <span className="hint">
                <a href={driveArchiveLink(location)} target="_blank" rel="noreferrer noopener">
                  Buka berkas di Drive <Icon name="external" size={11} />
                </a>
                {' · '}
                {/* ID ini yang harus dimasukkan di perangkat lain (bukan ID folder). */}
                <button
                  type="button"
                  className="link-btn"
                  onClick={async () => {
                    const ok = await copy(location);
                    toast[ok ? 'success' : 'error'](
                      ok ? 'ID berkas arsip disalin. Tempel di perangkat lain.' : 'Gagal menyalin ID berkas.',
                    );
                  }}
                >
                  Salin ID berkas arsip
                </button>
              </span>
            )}
          </label>
        )}
      </div>

      {provider === 'drive' && (
        <>
          <label className="field" style={{ marginTop: 12 }}>
            <span className="label">API Key Google Drive untuk mode pengunjung *</span>
            <input className="input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" aria-label="API Key Drive untuk pengunjung" />
            <span className="hint">Kunci API berbeda dari OAuth Client ID/secret. Batasi ke Google Drive API dan domain website; API key ini akan ikut di tautan publik supaya pengawas tidak perlu login.</span>
          </label>
          <p className="tiny" role="note">Dengan mengaktifkan mode pengunjung, berkas arsip JSON dibagikan baca-saja kepada siapa pun yang memiliki tautan. Jangan simpan informasi rahasia di dalam arsip.</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={connectDrive}
              disabled={busy !== ''}
            >
              <Icon name="drive" size={14} />
              {busy === 'auth' ? 'Membuka izin Google…' : busy === 'create' ? 'Menyiapkan berkas…' : 'Hubungkan & buat berkas arsip'}
            </button>
          </div>
          <p className="tiny" style={{ marginTop: 6 }}>
            Sekali klik: masuk dengan akun Google sekolah, berkas <code>{ARCHIVE_FILE_NAME}</code> dibuat dan dibagikan
            baca-saja untuk pengunjung, lalu arsip disimpan. Pengunjung tidak diminta login.
          </p>

          <div className="form-grid" style={{ marginTop: 12 }}>
            <label className="field">
              <span className="label">Folder Drive tujuan (opsional)</span>
              <input
                className="input"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/… atau ID folder"
                aria-label="Folder Drive tujuan"
              />
              <span className="hint">Kosongkan agar berkas dibuat di folder utama Drive.</span>
            </label>
            <label className="field">
              <span className="label">Token Google (terisi otomatis)</span>
              <input
                className="input"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Tempel access token Google Drive"
                aria-label="Token Google Drive"
              />
            </label>
          </div>
        </>
      )}

      {provider === 'generic' && (
        <>
          <label className="field" style={{ marginTop: 12 }}>
            <span className="label">Kunci arsip (opsional)</span>
            <input
              className="input"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="smpn-2-cilacap"
              aria-label="Kunci arsip"
            />
            <span className="hint">
              Dikirim sebagai <code>?kelas=</code> dan header <code>X-Archive-Key</code> supaya satu server bisa dipakai
              beberapa sekolah.
            </span>
          </label>

          <div className="snippet-box" style={{ marginTop: 12 }}>
            <div className="spread" style={{ marginBottom: 6 }}>
              <div className="segmented" role="tablist" aria-label="Contoh kode server">
                {(
                  [
                    ['worker', 'Cloudflare Worker'],
                    ['php', 'PHP hosting sekolah'],
                  ] as const
                ).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={snippet === value}
                    className={snippet === value ? 'is-active' : ''}
                    onClick={() => setSnippet(value)}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={copySnippet}>
                <Icon name="copy" size={13} /> Salin kode
              </button>
            </div>
            <pre className="snippet-code" aria-label="Contoh kode penyimpanan">
              <code>{snippet === 'worker' ? WORKER_SNIPPET : PHP_SNIPPET}</code>
            </pre>
            <p className="tiny">
              Unggah ke hosting/Worker Anda, lalu tempel alamatnya di kolom di atas. Data tetap milik sekolah.
            </p>
          </div>
        </>
      )}

      <hr className="divider" style={{ marginBlock: 16 }} />

      <h3 className="label" style={{ marginBottom: 6 }}>
        Penyimpanan kedua (opsional)
      </h3>
      <p className="tiny" style={{ marginBottom: 10 }}>
        Aktifkan agar arsip tersimpan di dua tempat sekaligus — misalnya Drive sebagai salinan utama dan database
        sekolah sebagai cadangan. Saat membaca, aplikasi memakai tempat pertama yang menjawab.
      </p>

      <label className="check-row">
        <input
          type="checkbox"
          checked={mirrorOn}
          onChange={(e) => setMirrorOn(e.target.checked)}
          aria-label="Aktifkan penyimpanan kedua"
        />
        <span>Simpan juga ke penyimpanan kedua</span>
      </label>

      {mirrorOn && (
        <div className="form-grid" style={{ marginTop: 12 }}>
          <label className="field">
            <span className="label">Jenis penyimpanan kedua</span>
            <select
              className="select"
              value={mirrorProvider}
              onChange={(e) => setMirrorProvider(e.target.value as CloudProvider)}
              aria-label="Jenis penyimpanan kedua"
            >
              <option value="generic">Database / API sendiri</option>
              <option value="drive">Google Drive (berkas arsip JSON)</option>
            </select>
          </label>
          <label className="field">
            <span className="label">
              {mirrorProvider === 'drive' ? 'ID berkas arsip Drive' : 'Alamat database (HTTPS)'}
            </span>
            <input
              className="input"
              value={mirrorLocation}
              onChange={(e) => setMirrorLocation(e.target.value)}
              placeholder={
                mirrorProvider === 'drive'
                  ? 'https://drive.google.com/file/d/… atau ID berkas'
                  : 'https://arsip.sekolah.sch.id/api/v1/arsip'
              }
              aria-label="Lokasi penyimpanan kedua"
              inputMode="url"
            />
          </label>
          {mirrorProvider === 'generic' && (
            <label className="field">
              <span className="label">Kunci arsip kedua (opsional)</span>
              <input
                className="input"
                value={mirrorKey}
                onChange={(e) => setMirrorKey(e.target.value)}
                placeholder="smpn-2-cilacap"
                aria-label="Kunci arsip kedua"
              />
            </label>
          )}
          {mirrorProvider === 'drive' && (
            <label className="field">
              <span className="label">Folder Drive berkas kedua (opsional)</span>
              <input
                className="input"
                value={mirrorFolder}
                onChange={(e) => setMirrorFolder(e.target.value)}
                placeholder="ID folder Drive"
                aria-label="Folder Drive penyimpanan kedua"
              />
            </label>
          )}
        </div>
      )}

      <label className="check-row" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={autoSync} onChange={(e) => setAutoSync(e.target.checked)} />
        <span>Simpan otomatis ke penyimpanan bersama setiap ada perubahan</span>
      </label>

      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>
          <Icon name="check" size={14} /> Simpan pengaturan
        </button>
        <button type="button" className="btn btn-sm" onClick={pullNow} disabled={!cloud.connected || busy !== ''}>
          <Icon name="download" size={14} /> {busy === 'pull' ? 'Memuat…' : 'Muat dari penyimpanan'}
        </button>
        <button type="button" className="btn btn-sm" onClick={pushNow} disabled={!cloud.connected || busy !== ''}>
          <Icon name="upload" size={14} /> {busy === 'push' ? 'Menyimpan…' : 'Simpan ke penyimpanan'}
        </button>
        {cloud.connected && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              cloud.forget();
              setProvider('none');
              setLocation('');
              setToken('');
              setAutoSync(false);
              setMirrorOn(false);
              setMirrorLocation('');
              setMirrorKey('');
              setMirrorFolder('');
              toast.toast('Koneksi penyimpanan bersama dilepas. Data lokal tetap ada.');
            }}
          >
            <Icon name="close" size={14} /> Lepas
          </button>
        )}
      </div>

      {storesOf(cloud.config).length > 1 && (
        <ul className="store-list" aria-label="Penyimpanan aktif">
          {storesOf(cloud.config).map((store) => (
            <li key={store.location}>
              <Icon name={store.provider === 'drive' ? 'drive' : 'database'} size={13} />
              <span>
                {store.provider === 'drive' ? 'Google Drive' : 'Database'} · <code>{store.location.slice(0, 48)}</code>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Status arsip online bawaan.
 *
 * Tujuannya jujur dan jelas: pengguna harus tahu apakah arsipnya sudah
 * tersimpan online, di mana, dan apakah perangkat lain akan melihatnya.
 */
function BuiltinStatusRow({
  status,
  active,
  onToggle,
}: {
  status: BuiltinStatus;
  active: boolean;
  onToggle: () => void;
}) {
  if (!status.ready) {
    return (
      <div className="sync-status is-off" role="status">
        <Icon name="info" size={15} />
        <div>
          <strong>Arsip online belum tersedia</strong>
          <p className="tiny">
            Alamat ini belum punya penyimpanan online, jadi arsip hanya ada di perangkat ini. Isi “Jenis penyimpanan”
            di bawah (Drive atau database sekolah) agar perangkat lain melihat arsip yang sama.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="sync-status is-ok" role="status">
      <Icon name="database" size={15} />
      <div>
        <strong>Arsip online aktif</strong>
        <p className="tiny">
          {status.exists
            ? `Arsip sekolah tersimpan online${status.sekolah ? ` (${status.sekolah})` : ''}${
                status.dokumen !== undefined ? ` · ${status.dokumen} dokumen` : ''
              }. HP atau laptop lain yang membuka tautan sekolah membaca arsip ini otomatis.`
            : 'Perubahan pertama akan langsung tersimpan online dan terbaca di perangkat lain yang membuka tautan sekolah.'}
          {status.mode === 'sementara'
            ? ' Catatan: penyimpanan sementara — minta admin memasang Blob agar permanen.'
            : ''}
        </p>
        <button type="button" className="link-btn" onClick={onToggle}>
          {active ? 'Matikan arsip online' : 'Aktifkan arsip online'}
        </button>
      </div>
    </div>
  );
}
