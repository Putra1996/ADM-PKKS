import { useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { usePageMeta } from '../lib/hooks';

interface Faq {
  q: string;
  a: string[];
  tag: string;
}

const FAQS: Faq[] = [
  {
    q: 'Bagaimana cara menghubungkan folder Google Drive?',
    tag: 'Drive',
    a: [
      'Buka menu Drive, lalu isi API key dari Google Cloud Console. Aktifkan “Google Drive API” pada Library terlebih dahulu.',
      'Bagikan folder Drive dengan akses “Siapa saja yang memiliki link” sebagai Pelihat, lalu tempel tautan folder di kolom yang tersedia.',
      'Tekan Simpan & lanjut. Daftar berkas akan muncul dan Anda dapat memilih berkas untuk diimpor ke arsip.',
    ],
  },
  {
    q: 'Kenapa dokumen Drive tidak muncul di arsip?',
    tag: 'Drive',
    a: [
      'Pastikan folder dibagikan publik, atau hubungkan akun Google untuk folder privat.',
      'Periksa apakah Google Drive API sudah aktif dan API key tidak dibatasi ke situs lain.',
      'Coba tekan “Muat ulang”. Jika masih gagal, pesan kesalahan akan menampilkan langkah perbaikannya.',
    ],
  },
  {
    q: 'Bagaimana memakai mode baca seperti buku?',
    tag: 'Membaca',
    a: [
      'Buka dokumen PDF, lalu pilih tab “Mode Buku”. Geser ke kiri/kanan atau gunakan tombol panah untuk membalik halaman.',
      'Gunakan ikon A− / A+ untuk memperbesar halaman, dan tombol dua halaman untuk tampilan seperti buku terbuka.',
      'Pilih tema kertas, terang, gelap, atau senja agar mata tetap nyaman. Progres baca tersimpan otomatis.',
    ],
  },
  {
    q: 'Berapa ukuran berkas yang bisa diunggah?',
    tag: 'Unggahan',
    a: [
      'Maksimal 25 MB per berkas, dengan format PDF, JPG, PNG, atau WEBP.',
      'Berkas unggahan disimpan di penyimpanan peramban (IndexedDB) pada perangkat Anda. Untuk berbagi dengan guru lain, simpan berkas di Drive lalu impor tautannya.',
    ],
  },
  {
    q: 'Bagaimana cara membuat dan mencetak kode QR?',
    tag: 'QR',
    a: [
      'Buka menu Kode QR, pilih halaman atau dokumen yang ingin dibagikan.',
      'Isi “Alamat publik website” di Pengaturan agar QR mengarah ke domain tetap, bukan alamat sementara.',
      'Unduh PNG atau SVG, cetak minimal 3 × 3 cm, lalu tempel di papan pengumuman. Pindai lewat menu Pindai atau kamera ponsel.',
    ],
  },
  {
    q: 'Apakah data aman jika memakai komputer bersama?',
    tag: 'Privasi',
    a: [
      'Arsip dan pengaturan hanya tersimpan di peramban perangkat ini, tidak di server.',
      'Jika komputer dipakai bersama, unduh cadangan lalu tekan “Hapus semua data” di Pengaturan → Data.',
      'Hindari menyimpan API key pada perangkat publik.',
    ],
  },
  {
    q: 'Apakah website bisa dibuka tanpa internet?',
    tag: 'Privasi',
    a: [
      'Halaman yang pernah dibuka akan tersimpan di cache peramban sehingga tetap tampil saat sinyal lemah.',
      'Dokumen dari Google Drive memerlukan internet karena berkasnya diambil langsung dari Drive.',
      'Anda dapat memasang aplikasi ini ke layar utama (Add to Home Screen) agar terbuka seperti aplikasi biasa.',
    ],
  },
];

const STEPS = [
  { icon: 'download', title: '1. Simpan berkas di Drive', text: 'Kumpulkan dokumen PKKS dalam satu folder Drive milik sekolah.' },
  { icon: 'drive', title: '2. Hubungkan folder', text: 'Isi API key, tempel tautan folder, lalu impor berkas yang dibutuhkan.' },
  { icon: 'archive', title: '3. Rapikan arsip', text: 'Tambahkan kategori, guru pemilik, dan tag agar mudah dicari.' },
  { icon: 'qr', title: '4. Bagikan lewat QR', text: 'Cetak kode QR dokumen penting dan tempel di ruang guru.' },
];

export function Bantuan({ navigate }: { navigate: (path: string) => void }) {
  const [open, setOpen] = useState<number | null>(0);
  const [filter, setFilter] = useState('Semua');
  usePageMeta('Panduan — ADM PKKS', 'Panduan penggunaan arsip digital PKKS: Google Drive, mode baca buku, kode QR, dan privasi data.');

  const tags = ['Semua', ...Array.from(new Set(FAQS.map((f) => f.tag)))];
  const list = filter === 'Semua' ? FAQS : FAQS.filter((f) => f.tag === filter);

  return (
    <div className="page help-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Panduan</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Cara memakai ADM PKKS
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 640 }}>
            Empat langkah singkat untuk memindahkan arsip kertas ke arsip digital yang rapi, mudah dicari, dan cepat
            dibagikan.
          </p>
        </div>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate('#/drive')}>
          <Icon name="drive" size={15} /> Mulai dari Drive
        </button>
      </div>

      <div className="steps-grid">
        {STEPS.map((s, i) => (
          <div key={s.title} className="step-card">
            <span className="step-badge">
              <Icon name={s.icon} size={18} />
            </span>
            <h2 className="h3">{s.title}</h2>
            <p className="tiny">{s.text}</p>
            {i < STEPS.length - 1 && <span className="step-arrow" aria-hidden="true">→</span>}
          </div>
        ))}
      </div>

      <div className="help-columns">
        <section>
          <div className="spread" style={{ marginBottom: 12 }}>
            <h2 className="h2">Pertanyaan umum</h2>
            <div className="chip-row">
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={filter === t ? 'chip is-active' : 'chip'}
                  aria-pressed={filter === t}
                  onClick={() => setFilter(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="faq-list">
            {list.map((f, i) => {
              const isOpen = open === i;
              return (
                <div key={f.q} className={`faq${isOpen ? ' is-open' : ''}`}>
                  <button
                    type="button"
                    className="faq-q"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : i)}
                  >
                    <span className="badge badge-outline">{f.tag}</span>
                    <span style={{ flex: 1, textAlign: 'left' }}>{f.q}</span>
                    <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={16} />
                  </button>
                  {isOpen && (
                    <div className="faq-a">
                      {f.a.map((p, idx) => (
                        <p key={idx} className="tiny" style={{ fontSize: 13.5, lineHeight: 1.65 }}>
                          {p}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <aside className="side-stack">
          <div className="panel">
            <h2 className="h3" style={{ marginBottom: 10 }}>
              Pintasan papan tombol
            </h2>
            <dl className="shortcut-list">
              <div>
                <dt>Cari dokumen</dt>
                <dd>
                  <kbd>/</kbd> atau <kbd>Ctrl</kbd>+<kbd>K</kbd>
                </dd>
              </div>
              <div>
                <dt>Halaman berikut</dt>
                <dd>
                  <kbd>→</kbd> / <kbd>PgDn</kbd>
                </dd>
              </div>
              <div>
                <dt>Halaman sebelumnya</dt>
                <dd>
                  <kbd>←</kbd> / <kbd>PgUp</kbd>
                </dd>
              </div>
              <div>
                <dt>Zoom in / out</dt>
                <dd>
                  <kbd>+</kbd> / <kbd>-</kbd>
                </dd>
              </div>
              <div>
                <dt>Layar penuh</dt>
                <dd>
                  <kbd>F</kbd>
                </dd>
              </div>
              <div>
                <dt>Ganti tema baca</dt>
                <dd>
                  <kbd>T</kbd>
                </dd>
              </div>
            </dl>
          </div>

          <div className="panel">
            <h2 className="h3" style={{ marginBottom: 8 }}>
              Butuh bantuan lain?
            </h2>
            <p className="tiny" style={{ marginBottom: 12 }}>
              Hubungi admin arsip sekolah atau pengawas pendamping untuk pengaturan Drive dan akun.
            </p>
            <div className="row-tight">
              <button type="button" className="btn btn-sm btn-soft" onClick={() => navigate('#/pengaturan')}>
                <Icon name="settings" size={14} /> Pengaturan
              </button>
              <button type="button" className="btn btn-sm" onClick={() => navigate('#/tentang')}>
                <Icon name="info" size={14} /> Tentang
              </button>
            </div>
          </div>

          <div className="panel tip-panel">
            <span className="badge badge-amber">
              <Icon name="lightbulb" size={12} /> Catatan
            </span>
            <p className="tiny" style={{ marginTop: 8 }}>
              Dokumen akuntabilitas PKKS bukan dokumen tambahan. Gunakan berkas yang memang sudah dihasilkan dalam
              tugas sehari-hari — kurikulum, kehadiran, laporan, dan hasil observasi.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
