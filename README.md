# ADM PKKS — Arsip Digital Pengelolaan Kinerja Kepala Sekolah

Website arsip digital untuk menyimpan, mencari, membaca, dan membagikan dokumen **PKKS
(Pengelolaan Kinerja Kepala Sekolah)**. Dokumen tetap tersimpan di **Google Drive** sekolah,
lalu ditampilkan di website dengan **mode baca seperti buku digital** dan dibagikan lewat
**kode QR**.

> Aplikasi ini berjalan sepenuhnya di peramban (static site). Tidak ada server aplikasi,
> tidak ada database pusat, dan tidak ada pelacakan pengguna.

---

## ✨ Fitur

| Fitur | Keterangan |
| --- | --- |
| **Arsip terpusat** | Kategori mengikuti alur PKKS: Perencanaan, Praktik Kinerja, Pengembangan Kompetensi, Perilaku Kerja, Dokumen Akuntabilitas, Lainnya. |
| **Integrasi Google Drive** | Baca isi folder Drive lewat API key (folder publik) atau akun Google (OAuth, folder privat). Impor berkas sekali klik dengan tautan pratinjau otomatis. |
| **Mode baca buku digital** | Render PDF dengan PDF.js, balik halaman (tombol, panah keyboard, geser di layar sentuh), tampilan satu/dua halaman, zoom, dan 4 tema baca (kertas, terang, gelap, senja). Progres baca tersimpan otomatis. |
| **Kode QR** | Generator QR untuk beranda, arsip, atau dokumen tertentu; unduh PNG/SVG, cetak lembar QR, dan pemindai QR berbasis kamera (diproses di perangkat). |
| **Unggah lokal** | Berkas PDF/JPG/PNG/WEBP hingga 25 MB disimpan di IndexedDB perangkat. |
| **Pencarian cepat** | Pencarian judul, tag, kategori, guru, dan periode — buka dengan tombol `/` atau `Ctrl/⌘ + K`. |
| **Pengaturan lengkap** | Profil sekolah, daftar guru, tema antarmuka, ukuran huruf, tema baca, mode halaman, kurangi animasi. |
| **Cadangan data** | Ekspor/impor arsip sebagai JSON, atur ulang, dan hapus data. |
| **Ringan & offline** | Code splitting per halaman, service worker (PWA), bisa dipasang ke layar utama. |
| **Ramah aksesibilitas** | Navigasi keyboard, label ARIA, focus trap pada dialog, kontras warna, dan `prefers-reduced-motion`. |

---

## 🚀 Menjalankan

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build      # produksi ke dist/
npm run preview    # cek hasil build
npm run test       # 90+ pengujian otomatis (unit + integrasi)
npm run typecheck  # TypeScript strict
```

Persyaratan: Node.js ≥ 20.

---

## 🔗 Menghubungkan Google Drive

1. **Bagikan folder** di Drive → *Bagikan* → **Siapa saja yang memiliki link** (Pelihat).
2. **Buat API key** di [Google Cloud Console](https://console.cloud.google.com/) →
   *APIs & Services* → *Library* → aktifkan **Google Drive API** → *Credentials* → *Create API key*.
3. Buka menu **Drive** di aplikasi, tempel API key dan tautan folder
   (`https://drive.google.com/drive/folders/…`), lalu **Simpan & lanjut**.
4. Pilih berkas dari daftar dan tekan **Impor ke arsip**.

> Panduan langkah-demi-langkah untuk akun **belajar.id** (termasuk bila Cloud Console diblokir
> admin domain sekolah atau wajib 2SV yang dilarang kebijakan domain):
> [`docs/api-google-drive-akun-belajar-id.md`](docs/api-google-drive-akun-belajar-id.md).
>
> Tidak bisa memakai Google Cloud sama sekali? Arsip bersama tetap jalan lewat
> **Worker arsip sekolah** — [`docs/worker-arsip-sekolah.js`](docs/worker-arsip-sekolah.js) (Cloudflare,
> 5 menit) atau [`docs/server-arsip-sekolah.mjs`](docs/server-arsip-sekolah.mjs) (Node). Pasang, lalu isi
> alamatnya di *Pengaturan → Data & cadangan → Penyimpanan bersama → Database / API sendiri*.

**Folder privat (opsional):** buat *OAuth Client ID* (Web application), tambahkan alamat
website ke **Authorized JavaScript origins**, isi Client ID di menu Drive, lalu tekan
**Hubungkan akun Google**. Token akses hanya hidup di memori tab dan kedaluwarsa otomatis.

> API key dan Client ID hanya disimpan di `localStorage` peramban. Jangan gunakan komputer
> bersama tanpa menghapus data setelah selesai (Pengaturan → Privasi).

---

## 🗂️ Struktur proyek

```
src/
├─ App.tsx                # shell aplikasi, routing, layout
├─ main.tsx               # bootstrap React + service worker
├─ components/
│  ├─ Header.tsx Footer.tsx DocCard.tsx DocForm.tsx
│  ├─ SearchDialog.tsx Onboarding.tsx
│  ├─ PdfBook.tsx         # renderer PDF.js + cache halaman
│  └─ ui/                 # Icon, Modal, Toast
├─ pages/                 # Beranda, Arsip, Lihat, Drive, QrPage, Pindai, Pengaturan, Bantuan, Tentang
├─ lib/                   # drive, qr, router, storage, blobStore, googleAuth, format, hooks
├─ state/                 # seed + reducer/store (useReducer + debounced persist)
└─ styles/                # base.css (design system), app.css (komponen & layout)
public/
├─ sample/                # 3 contoh PDF + 1 sertifikat SVG
├─ pdfjs/                 # standard_fonts + cmaps untuk PDF.js
└─ icons/, manifest.webmanifest, sw.js
tests/                    # 9 berkas uji: unit, integrasi, audit aksesibilitas
scripts/make-samples.py   # pembuat ulang PDF contoh
```

---

## 🧪 Pengujian & audit

```bash
npm run audit
```

Cakupan pengujian:

- **Unit** — parsing tautan Drive, URL pratinjau, format tanggal/angka Indonesia, router,
  validasi payload QR, migrasi state, penyimpanan aman.
- **API Drive** — parameter permintaan, pagination, deteksi `401/403/404/500`, kegagalan
  jaringan, dan pembatalan (`AbortController`).
- **Integrasi** — pemasangan seluruh aplikasi: navigasi semua halaman, pencarian, filter,
  tambah/edit dokumen, pembaca (balik halaman, tema, mode), QR, pemindai, pengaturan,
  onboarding.
- **PDF.js nyata** — memuat PDF contoh asli dan merender halaman ke canvas.
- **QR end-to-end** — encode → PNG → decode ulang memakai pustaka pemindai yang sama.
- **Audit UI** — setiap halaman bebas error konsol, satu `<h1>`, semua tombol punya nama,
  semua input berlabel, tautan aman.

---

## ☁️ Deploy

Repositori sudah menyertakan `vercel.json` (rewrite SPA, cache header, header keamanan,
izin kamera untuk pemindai QR).

**Vercel:** hubungkan repositori → framework **Vite** → build `npm run build` → output `dist`.
Atau dari terminal: `npx vercel --prod`.

**Host statis lain (GitHub Pages, Netlify):** unggah isi `dist/`. Routing memakai hash
(`#/arsip`), sehingga deep link dan kode QR tetap bekerja tanpa aturan rewrite tambahan.
Tautan gaya path (`/arsip`, `/lihat/<id>`) juga dikenali — dipakai oleh shortcut PWA —
selama host mengarahkan semua path ke `index.html` (sudah diatur di `vercel.json`).

Setelah domain tetap tersedia, isi **Alamat publik website** di
*Pengaturan → Profil sekolah* agar kode QR yang dicetak mengarah ke domain yang benar.

---

## 🔐 Privasi & keamanan

- Arsip, pengaturan, dan kunci Drive disimpan **di peramban perangkat**, tidak di server.
- Berkas Drive dibaca langsung dari Google; tidak ada salinan yang diunggah ke pihak lain.
- Kamera hanya aktif saat tombol pindai ditekan dan bingkai diproses lokal.
- Gunakan *Pengaturan → Data* untuk mengekspor cadangan sebelum berpindah perangkat.

---

## 📚 Rujukan kebijakan

- Perdirjen GTK No. 7607/B.B1/HK.03/2023 — Pengelolaan Kinerja Guru dan Kepala Sekolah.
- Perdirjen GTK No. 7327 Tahun 2023 — Model Kompetensi Kepala Sekolah.
- Rapor Pendidikan, Indikator D3 — Kepemimpinan Pembelajaran.

Aplikasi ini alat bantu pengarsipan, bukan sistem resmi penilaian kinerja.
