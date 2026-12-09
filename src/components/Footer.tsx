import { Icon } from './ui/Icon';

export function Footer({ navigate, adminMode = false }: { navigate: (path: string) => void; adminMode?: boolean }) {
  return (
    <footer className="app-footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="book" size={18} />
          </span>
          <div>
            <strong>ADM PKKS</strong>
            <p className="tiny">Arsip digital Pengelolaan Kinerja Kepala Sekolah.</p>
          </div>
        </div>

        {adminMode && <nav className="footer-links" aria-label="Tautan footer">
          <button type="button" onClick={() => navigate('#/arsip')}>
            Arsip
          </button>
          <button type="button" onClick={() => navigate('#/drive')}>
            Drive
          </button>
          <button type="button" onClick={() => navigate('#/qr')}>
            Kode QR
          </button>
          <button type="button" onClick={() => navigate('#/pindai')}>
            Pindai
          </button>
          <button type="button" onClick={() => navigate('#/bantuan')}>
            Panduan
          </button>
          <button type="button" onClick={() => navigate('#/tentang')}>
            Tentang
          </button>
        </nav>}

        <p className="tiny footer-note">
          <Icon name="shield" size={12} /> Data tersimpan di peramban Anda. Berkas dokumen tetap berada di Google
          Drive sekolah.
        </p>
      </div>
    </footer>
  );
}
