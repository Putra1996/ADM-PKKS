import { Icon } from './ui/Icon';

/**
 * Non-blocking first-run nudge.
 *
 * The old flow was a full-screen "atur nama sekolah" dialog on the very first
 * paint, which is what a QR visitor saw before the archive. Now the site opens
 * on the content and only this card explains the two things that still need a
 * human decision: the school identity and where the shared archive lives.
 *
 * Tanpa penyimpanan bersama, arsip hanya ada di peramban yang mengisinya —
 * perangkat lain (dan pengawas) akan melihat arsip contoh. Karena itu kartu ini
 * menampilkan tombol "Aktifkan arsip bersama", bukan hanya "atur nama sekolah".
 */
export function WelcomeCard({
  onStart,
  onDismiss,
  onOpenSettings,
  onSync,
  connected,
}: {
  onStart: () => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
  onSync: () => void;
  /** True when a shared store (Drive atau database) sudah dikonfigurasi. */
  connected: boolean;
}) {
  return (
    <div className="welcome-card" role="region" aria-label="Penyiapan cepat">
      <div className="welcome-card-body">
        <span className="welcome-card-icon" aria-hidden="true">
          <Icon name={connected ? 'check' : 'database'} size={18} />
        </span>
        <div>
          <strong>
            {connected
              ? 'Arsip bersama sudah aktif'
              : 'Agar perangkat lain melihat arsip yang sama'}
          </strong>
          <p className="tiny">
            {connected
              ? 'Isi arsip di sini akan tersimpan ke penyimpanan bersama dan terbaca di HP, laptop, maupun oleh pengawas.'
              : 'Selama penyimpanan bersama belum diatur, arsip hanya tersimpan di peramban ini. Hubungkan Google Drive atau database sekolah (±5 menit).'}
          </p>
        </div>
      </div>
      <div className="welcome-card-actions">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss}>
          Nanti saja
        </button>
        <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
          <Icon name="settings" size={14} /> Pengaturan
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={connected ? onStart : onSync}>
          {connected ? 'Atur identitas' : 'Aktifkan arsip bersama'}{' '}
          <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </div>
  );
}
