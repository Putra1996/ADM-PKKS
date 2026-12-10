# Arsip online bawaan — kenapa HP pengawas tidak perlu setting apa pun

Sebelum ini, arsip hanya "online" kalau admin menekan **Hubungkan & buat berkas
arsip** (butuh OAuth Client di Google Cloud, token 7 hari) atau menyalakan
database sendiri. Akibatnya HP pengawas yang membuka tautan sekolah hanya
melihat arsip contoh, dan admin harus menempelkan ID berkas di tiap perangkat.

Sekarang situs punya penyimpanan arsip sendiri di alamatnya:

| Bagian | Berkas | Isi |
| --- | --- | --- |
| Penyimpanan | `api/arsip.js` | Vercel Function `GET/PUT /api/arsip` |
| Klien | `src/lib/builtinArchive.ts` | deteksi, baca, tulis, realtime ringan |
| Panel | `src/components/CloudSyncPanel.tsx` | status "Arsip online aktif" |

## Cara kerjanya

1. Saat dibuka, aplikasi memanggil `GET /api/arsip?status=1`.
   - Menjawab JSON → arsip online aktif, otomatis dipakai.
   - Menjawab halaman HTML (deploy statis) → kembali ke mode "hanya perangkat ini".
2. Perangkat baru (HP pengawas, jendela samaran) **langsung membaca** arsip
   sekolah dari `/api/arsip`. Arsip contoh dianggap "belum diisi"
   (`isPristine`), jadi tidak menghalangi.
3. Setiap perubahan dikirim otomatis 4 detik setelah editan terakhir, dan
   perangkat lain menyegarkan diri tiap 15 detik saat tab terlihat.
4. Tautan/QR sekolah membawa `?arsip=bawaan`, sehingga perangkat yang
   membukanya tidak perlu mengisi ID apa pun.

Penyimpanan milik admin (Drive / database / Worker sendiri) tetap menang: bila
**Jenis penyimpanan** diisi, arsip online bawaan tidak dipakai.

## Yang perlu disiapkan di Vercel

- **Wajib:** tidak ada. Fungsi `/api/arsip` langsung jalan; penyimpanannya
  sementara (`/tmp` + memori fungsi) — arsip tetap terbaca semua perangkat,
  tetapi bisa kembali ke arsip terakhir yang dikirim setelah redeploy.
- **Disarankan:** pasang **Vercel Blob** (Storage → Blob → Connect) agar arsip
  permanen. Fungsi ini memakai `BLOB_READ_WRITE_TOKEN` (+ `BLOB_STORE_ID` bila
  ada) tanpa dependensi tambahan.
- **Opsional:** `ARSIP_SECRET` untuk mengunci penulisan (aplikasi mengirim
  kolom *Kunci akses* sebagai `X-Archive-Key`), atau `ARSIP_URL` + `ARSIP_SECRET`
  agar fungsi ini hanya mem-proxy penyimpanan sekolah sendiri (Worker Node/PHP
  di `docs/worker-arsip-sekolah.js` / `docs/server-arsip-sekolah.mjs`).

Membaca arsip sengaja terbuka agar pengawas cukup membuka tautan sekolah.



## Google Drive dan akses pengunjung

- Saat arsip Drive dibuat dari panel, aplikasi memastikan berkas arsip JSON
  dibagikan **baca-saja** kepada siapa pun yang memiliki tautan. API Key Google
  Drive disertakan pada tautan publik agar perangkat tamu tidak perlu login.
  API key adalah kunci publik untuk browser, bukan OAuth Client secret; batasi
  hanya ke Drive API dan domain situs.
- Formulir **Unggah berkas** mengunggah PDF/gambar ke Google Drive memakai izin
  admin di browser, lalu memberi akses *reader* untuk tautan. Berkas yang
  diimpor dari folder Drive harus sudah dibagikan **Siapa saja yang memiliki
  link — Pelihat**; folder privat hanya terlihat oleh akun admin.
- Pengunggahan lama yang hanya tersimpan di IndexedDB browser tidak otomatis
  berpindah. Edit dokumen itu, pilih ulang berkas, lalu simpan untuk membuat
  salinan Drive yang dapat dibuka pengunjung.
- Berbagi baca-saja berarti orang yang mendapat tautan bisa membaca isi arsip
  dan dokumen publik. Jangan taruh berkas rahasia di dalam arsip pengunjung.

## Tampilan pengawas dan pengelola

- Semua browser baru dibuka dalam **Mode Pengawas**: hanya menu Beranda dan
  Arsip; halaman Arsip tidak menampilkan tombol tambah/edit/hapus/impor.
  Perangkat ini membaca arsip online dan tidak mengirim perubahan lokal kembali
  ke server.
- Browser admin mengaktifkan **Mode Pengelola** satu kali dengan membuka
  `https://adm-pkks.vercel.app/#/drive?kelola=1`. Pilihan disimpan hanya di
  browser itu. Perangkat lain tidak mewarisinya; tautan/QR untuk pengawas tetap
  membuka tampilan baca saja.
- Perangkat pengawas yang mencoba membuka Drive, QR, atau Pengaturan langsung
  akan kembali ke Beranda.
- Ini pemisahan tampilan, **bukan login/keamanan akun**. Jangan bagikan tautan
  `?kelola=1` kepada pengawas.

## Kalau ingin menutup arsip online

Pengaturan → Data & cadangan → **Matikan arsip online**. Data lokal tidak
hilang; tombol yang sama mengaktifkannya kembali.
