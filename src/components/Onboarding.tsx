import { useState } from 'react';
import { Icon } from './ui/Icon';
import { useStore } from '../state/store';

const SLIDES = [
  {
    icon: 'archive',
    title: 'Satu arsip untuk semua dokumen PKKS',
    body: 'Kategori mengikuti alur kinerja: perencanaan, praktik kinerja, pengembangan kompetensi, perilaku kerja, dan dokumen akuntabilitas.',
  },
  {
    icon: 'drive',
    title: 'Tarik berkas dari Google Drive',
    body: 'Hubungkan folder Drive sekolah sekali saja. Website akan menampilkan daftar berkas dan membuat tautan pratinjau otomatis.',
  },
  {
    icon: 'book',
    title: 'Baca seperti buku digital',
    body: 'Balik halaman dengan geser atau tombol panah, pilih tema kertas atau gelap, dan atur ukuran tampilan sesuai kenyamanan.',
  },
  {
    icon: 'qr',
    title: 'Buka cukup dengan pindai',
    body: 'Setiap halaman dan dokumen punya kode QR. Cetak dan tempel — siapa pun bisa membukanya tanpa mengetik alamat.',
  },
];

/** First-run welcome: sets the school name and fills the profile in one step. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const { state, actions } = useStore();
  const [step, setStep] = useState(0);
  const [school, setSchool] = useState(state.profile.schoolName);
  const [kepala, setKepala] = useState(state.profile.kepalaSekolah);
  const [tahun, setTahun] = useState(state.profile.tahunAjaran);

  const isForm = step === SLIDES.length;

  const finish = () => {
    actions.updateProfile({
      schoolName: school.trim() || state.profile.schoolName,
      kepalaSekolah: kepala.trim() || state.profile.kepalaSekolah,
      tahunAjaran: tahun.trim() || state.profile.tahunAjaran,
    });
    actions.finishOnboarding();
    onDone();
  };

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="onboarding-card">
        <div className="onboarding-head">
          <span className="brand-mark">
            <Icon name="book" size={18} />
          </span>
          <span className="badge badge-accent">Selamat datang</span>
        </div>

        {!isForm ? (
          <>
            <div className="onboarding-body" key={step}>
              <span className="onboarding-icon">
                <Icon name={SLIDES[step].icon} size={30} />
              </span>
              <h2 className="h1" id="onboarding-title">
                {SLIDES[step].title}
              </h2>
              <p className="lede">{SLIDES[step].body}</p>
            </div>
            <div className="onboarding-foot">
              <div className="dots" aria-hidden="true">
                {SLIDES.map((_, i) => (
                  <span key={i} className={i === step ? 'is-active' : ''} />
                ))}
              </div>
              <div className="row-tight">
                <button type="button" className="btn btn-sm btn-ghost" onClick={finish}>
                  Lewati
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setStep((s) => s + 1)}>
                  Lanjut <Icon name="arrowRight" size={14} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="onboarding-body">
              <h2 className="h1" id="onboarding-title">
                Lengkapi identitas sekolah
              </h2>
              <p className="lede">Nama ini muncul pada kode QR dan halaman baca. Anda dapat mengubahnya kapan saja.</p>
              <div className="stack" style={{ marginTop: 16 }}>
                <label className="field">
                  <span className="label">Nama sekolah</span>
                  <input className="input" value={school} onChange={(e) => setSchool(e.target.value)} autoFocus />
                </label>
                <label className="field">
                  <span className="label">Kepala sekolah</span>
                  <input className="input" value={kepala} onChange={(e) => setKepala(e.target.value)} />
                </label>
                <label className="field">
                  <span className="label">Tahun ajaran</span>
                  <input className="input" value={tahun} onChange={(e) => setTahun(e.target.value)} placeholder="2025/2026" />
                </label>
              </div>
            </div>
            <div className="onboarding-foot">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setStep((s) => s - 1)}>
                <Icon name="arrowLeft" size={14} /> Kembali
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={finish}>
                Mulai gunakan <Icon name="check" size={14} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
