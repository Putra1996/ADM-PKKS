import { Icon } from './ui/Icon';


/**
 * Non-blocking first-run nudge.
 *
 * The old flow was a full-screen "atur nama sekolah" dialog on the very first
 * paint, which is what a QR visitor saw before the archive. Now the site opens
 * on the content and only this card suggests finishing the identity — it can be
 * dismissed, and it disappears once a school name exists.
 */
export function WelcomeCard({
  onStart,
  onDismiss,
  onOpenSettings,
}: {
  onStart: () => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
}) {

  return (
    <div className="welcome-card" role="region" aria-label="Penyiapan cepat">
      <div className="welcome-card-body">
        <span className="welcome-card-icon" aria-hidden="true">
          <Icon name="book" size={18} />
        </span>
        <div>
          <strong>Lengkapi identitas sekolah</strong>
          <p className="tiny">
            Nama sekolah tampil pada kode QR dan halaman baca. Anda bisa mengisinya sekarang atau nanti lewat
            Pengaturan.
          </p>
        </div>
      </div>
      <div className="welcome-card-actions">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss}>
          Nanti saja
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenSettings}
        >
          <Icon name="settings" size={14} /> Buka Pengaturan
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={onStart}>
          Atur sekarang <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </div>
  );
}
