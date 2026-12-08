import { useState } from 'react';
import { Icon } from './ui/Icon';
import { useToast } from './ui/Toast';
import { useStore } from '../state/store';
import { useCloudSync } from '../state/useCloudSync';
import { parseDriveLink } from '../lib/drive';
import { formatRelative } from '../lib/format';
import type { CloudProvider } from '../lib/cloud';

const PROVIDER_LABEL: Record<CloudProvider, string> = {
  none: 'Hanya perangkat ini',
  drive: 'Google Drive (berkas arsip)',
  generic: 'Database / API sendiri',
};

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

  const [provider, setProvider] = useState<CloudProvider>(cloud.config.provider);
  const [location, setLocation] = useState(cloud.config.location);
  const [key, setKey] = useState(cloud.config.key ?? '');
  const [autoSync, setAutoSync] = useState(Boolean(cloud.config.autoSync));
  const [token, setToken] = useState(cloud.token);
  const [busy, setBusy] = useState<'' | 'pull' | 'push'>('');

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

  const save = () => {
    const target = normalizeLocation(location);
    if (provider !== 'none' && !target) {
      toast.error(
        provider === 'drive'
          ? 'ID atau tautan berkas arsip Drive belum valid.'
          : 'Alamat database harus diawali http:// atau https://',
      );
      return;
    }
    cloud.saveConfig({ provider, location: target, key: key.trim() || undefined, autoSync });
    cloud.saveToken(token);
    setLocation(target);
    toast.success('Penyimpanan bersama disimpan.');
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
    toast[ok ? 'success' : 'error'](ok ? 'Arsip sekolah disimpan ke penyimpanan bersama.' : cloud.message || 'Gagal menyimpan.');
  };

  return (
    <section className="panel" aria-labelledby="sync-title" style={{ marginTop: 18 }}>
      <h2 className="h3" id="sync-title" style={{ marginBottom: 4 }}>
        Arsip bersama (database)
      </h2>
      <p className="tiny" style={{ marginBottom: 14 }}>
        Agar pengawas atau guru lain yang membuka tautan sekolah melihat arsip yang sama, simpan arsip ke Drive atau
        database. Tanpa ini data hanya ada di peramban perangkat ini.
      </p>

      <div
        className={`sync-status is-${cloud.connected ? (cloud.status === 'error' ? 'error' : 'ok') : 'off'}`}
        role="status"
      >
        <Icon name={cloud.connected ? 'database' : 'info'} size={15} />
        <div>
          <strong>{PROVIDER_LABEL[cloud.config.provider]}</strong>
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
            <span className="label">{provider === 'drive' ? 'Tautan / ID berkas arsip' : 'Alamat database (HTTPS)'}</span>
            <input
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={
                provider === 'drive'
                  ? 'https://drive.google.com/file/d/… atau ID berkas'
                  : 'https://arsip.sekolah.sch.id/api/v1/arsip'
              }
              aria-label="Lokasi penyimpanan bersama"
              inputMode="url"
            />
          </label>
        )}
      </div>

      {provider === 'generic' && (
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
      )}

      {provider === 'drive' && (
        <label className="field" style={{ marginTop: 12 }}>
          <span className="label">Token Google (untuk menyimpan, opsional)</span>
          <input
            className="input"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Tempel access token Google Drive"
            aria-label="Token Google Drive"
          />
          <span className="hint">
            Membaca cukup dengan berkas yang dibagikan “Siapa saja dengan link”. Untuk menulis dari sini, hubungkan akun
            Google di menu Drive lalu tempel tokennya. Jangan bagikan token ini.
          </span>
        </label>
      )}

      <label className="check-row" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={autoSync} onChange={(e) => setAutoSync(e.target.checked)} />
        <span>Simpan otomatis ke penyimpanan bersama setiap ada perubahan</span>
      </label>

      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>
          <Icon name="check" size={14} /> Simpan pengaturan
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={pullNow}
          disabled={!cloud.connected || busy !== ''}
        >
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
              toast.toast('Koneksi penyimpanan bersama dilepas. Data lokal tetap ada.');
            }}
          >
            <Icon name="close" size={14} /> Lepas
          </button>
        )}
      </div>
    </section>
  );
}
