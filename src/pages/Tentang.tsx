import { Icon } from '../components/ui/Icon';
import { useStore } from '../state/store';
import { usePageMeta } from '../lib/hooks';

export function Tentang({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  usePageMeta('Tentang — ADM PKKS', 'Tentang aplikasi arsip digital Pengelolaan Kinerja Kepala Sekolah.');

  return (
    <div className="page about-page">
      <div className="about-hero">
        <span className="about-mark">
          <Icon name="book" size={30} />
        </span>
        <div>
          <span className="eyebrow">Tentang</span>
          <h1 className="h1">ADM PKKS</h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 640 }}>
            Arsip digital dokumen Pengelolaan Kinerja Kepala Sekolah. Dibuat agar guru dan kepala sekolah dapat
            menyimpan, mencari, membaca, dan membagikan dokumen kinerja dengan cepat — bahkan lewat pindaian kode QR.
          </p>
        </div>
      </div>

      <div className="about-grid">
        <section className="panel">
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Yang bisa dilakukan
          </h2>
          <ul className="feature-list">
            {[
              ['archive', 'Arsip terpusat', 'Kategori PKKS, tag, periode, dan pemilik dokumen.'],
              ['drive', 'Integrasi Google Drive', 'Tarik berkas dari folder publik atau akun sekolah.'],
              ['book', 'Mode baca buku', 'Balik halaman, dua halaman, zoom, tema baca.'],
              ['qr', 'Kode QR', 'Buat QR untuk halaman maupun dokumen tunggal.'],
              ['scan', 'Pemindai QR', 'Kamera atau unggah gambar, diproses di perangkat.'],
              ['search', 'Pencarian cepat', 'Tekan / untuk mencari seluruh arsip.'],
              ['shield', 'Privasi terjaga', 'Tanpa server, data tersimpan di peramban.'],
              ['wifi', 'Ringan & offline', 'Bisa dipasang seperti aplikasi di layar utama.'],
            ].map(([icon, title, text]) => (
              <li key={title}>
                <span className="feature-icon">
                  <Icon name={icon} size={16} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p className="tiny">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Rujukan kebijakan
          </h2>
          <ul className="ref-list">
            <li>
              <strong>Perdirjen GTK No. 7607/B.B1/HK.03/2023</strong>
              <p className="tiny">Pengelolaan kinerja guru dan kepala sekolah: perencanaan, pelaksanaan, penilaian, tindak lanjut.</p>
            </li>
            <li>
              <strong>Perdirjen GTK No. 7327 Tahun 2023</strong>
              <p className="tiny">Model kompetensi kepala sekolah sebagai acuan indikator pengembangan kompetensi.</p>
            </li>
            <li>
              <strong>Rapor Pendidikan — Indikator D3</strong>
              <p className="tiny">Kepemimpinan pembelajaran menjadi acuan sub indikator praktik kinerja kepala sekolah.</p>
            </li>
          </ul>
          <p className="tiny" style={{ marginTop: 10 }}>
            Aplikasi ini adalah alat bantu pengarsipan, bukan sistem resmi penilaian kinerja. Dokumen resmi tetap
            dikelola melalui platform yang ditetapkan Kemendikdasmen dan e-Kinerja BKN.
          </p>
        </section>

        <section className="panel">
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Satuan pendidikan
          </h2>
          <dl className="meta-list">
            <div>
              <dt>Sekolah</dt>
              <dd>{state.profile.schoolName}</dd>
            </div>
            <div>
              <dt>NPSN</dt>
              <dd>{state.profile.npsn || '—'}</dd>
            </div>
            <div>
              <dt>Kepala sekolah</dt>
              <dd>{state.profile.kepalaSekolah}</dd>
            </div>
            <div>
              <dt>Pengawas</dt>
              <dd>{state.profile.pengawas}</dd>
            </div>
            <div>
              <dt>Tahun ajaran</dt>
              <dd>{state.profile.tahunAjaran}</dd>
            </div>
            <div>
              <dt>Wilayah</dt>
              <dd>{state.profile.kota}</dd>
            </div>
          </dl>
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('#/pengaturan')}>
              <Icon name="edit" size={14} /> Ubah profil
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('#/bantuan')}>
              <Icon name="help" size={14} /> Panduan
            </button>
          </div>
        </section>

        <section className="panel">
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Teknologi
          </h2>
          <p className="tiny" style={{ marginBottom: 10 }}>
            Dibangun sebagai aplikasi web statis yang ringan: React + TypeScript, Vite, PDF.js untuk mode buku, dan
            generator QR mandiri. Tidak ada server aplikasi dan tidak ada pelacakan pengguna.
          </p>
          <div className="chip-row">
            {['React', 'TypeScript', 'Vite', 'PDF.js', 'IndexedDB', 'PWA', 'Vercel'].map((t) => (
              <span key={t} className="badge badge-outline">
                {t}
              </span>
            ))}
          </div>
          <p className="tiny" style={{ marginTop: 12 }}>
            Versi aplikasi {state.version}. Data arsip tersimpan di perangkat ini — unduh cadangan secara berkala di
            Pengaturan → Data.
          </p>
        </section>
      </div>
    </div>
  );
}
