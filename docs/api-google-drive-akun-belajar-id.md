# Mendapatkan API Google Drive dengan akun belajar.id

Panduan ini untuk kepala sekolah / operator yang memakai **akun belajar.id** (`@guru.sd.belajar.id`,
`@admin.sd.belajar.id`, dst.) untuk menghubungkan folder Google Drive sekolah ke aplikasi **ADM PKKS**
(`https://adm-pkks.vercel.app`).

Intinya: **API key dan Client ID bukan milik akun Drive**, tetapi milik sebuah **project di Google Cloud
Console**. Akun belajar.id hanya dipakai untuk *membuat* project itu dan (opsional) untuk memberi izin OAuth.

---

## Ringkasan cepat

| Kebutuhan | Yang harus dibuat | Butuh login Google? |
| --- | --- | --- |
| Membaca folder Drive yang dibagikan "Siapa saja dengan link" | **API key** | Tidak (cukup saat membuatnya di Cloud Console) |
| Membaca/menulis folder Drive **privat** milik guru | **OAuth Client ID** (Web application) | Ya, sekali saat "Hubungkan akun Google" |

Kalau hanya ingin arsip bisa dibaca pengawas: **cukup langkah 1–4 (API key)**. Langkah OAuth hanya perlu
apabila folder sekolah tidak boleh dibagikan publik.

---

## Langkah 0 — Cek dulu apakah akun belajar.id boleh membuka Cloud Console

1. Buka <https://console.cloud.google.com> di jendela **incognito** (agar tidak memakai akun Gmail pribadi).
2. Masuk dengan akun belajar.id.

Hasil yang mungkin muncul:

- **Bisa masuk dan tombol "Create project" aktif** → lanjut ke Langkah 1.
- **Halaman kosong / project gagal dibuat** → layanan *Google Cloud* untuk domain sekolah dimatikan oleh
  admin Google Workspace dinas/sekolah. Hanya **super admin** domain yang bisa menyalakan:
  *Admin console → Apps → Additional Google services → Google Cloud → On for everyone*.
  Praktisnya: ajukan ke admin dinas, atau pakai akun Gmail pribadi (Langkah alternatif di bawah).
- **"You don't have permission"** → akun belajar.id hanya diberi akses Workspace biasa, bukan Cloud.
  Sama seperti di atas: minta admin, atau pakai akun Gmail pribadi.

> Catatan penting: banyak domain belajar.id menonaktifkan Cloud Console untuk guru/siswa karena alasan
> keamanan. Kalau demikian, **tidak ada pengaturan di aplikasi yang bisa mengakalinya** — tetap butuh
> persetujuan admin domain.

---

## Langkah 1 — Buat project

1. Buka <https://console.cloud.google.com/projectcreate>.
2. Isi **Project name**: `ADM PKKS Sekolah` (bebas).
3. **Location/Organization**: biarkan *No organization* bila muncul.
4. Klik **Create**, tunggu sampai project terpilih di dropdown atas.

## Langkah 2 — Aktifkan Google Drive API

1. Buka <https://console.cloud.google.com/apis/library/drive.googleapis.com>.
2. Pastikan project yang benar terpilih di bagian atas.
3. Klik **Enable** (kalau sudah aktif, tombolnya bertuliskan *Manage*).

## Langkah 3 — Buat API key (untuk folder publik)

1. Buka **APIs & Services → Credentials** (atau <https://console.cloud.google.com/apis/credentials>).
2. **Create credentials → API key**.
3. Salin kunci `AIza…` yang muncul. Klik **Edit API key** lalu **API restrictions → Restrict key →
   Google Drive API** dan **Application restrictions → Websites →**
   `https://adm-pkks.vercel.app/*` (tambahkan juga `http://localhost:5173/*` bila mengembangkan lokal).
   Ini mencegah kunci dipakai situs lain.
4. Simpan. Kunci ini **boleh** ditempel di aplikasi (memang dirancang untuk browser), tetapi jangan
   dibagikan di grup WhatsApp atau dokumen publik.

## Langkah 4 — Siapkan folder Drive sekolah

1. Di <https://drive.google.com>, buat folder, misalnya **ARSIP PKKS SDN KLUMPRIT 04**.
2. Klik kanan folder → **Share / Bagikan** → **General access** → **Anyone with the link** → **Viewer**.
3. **Copy link**. Bentuknya `https://drive.google.com/drive/folders/XXXXXXXX`.
4. Di aplikasi: menu **Drive → Langkah 1 (API key / akun Google & tautan folder)** → tempel API key dan
   tautan folder → **Simpan & lanjut** → pilih berkas → **Impor ke arsip**.

Sampai di sini arsip sudah bisa diisi dari Drive, dan pengawas yang punya tautan bisa melihat isi folder.

## Langkah 5 (opsional) — OAuth Client ID untuk folder privat

Dipakai bila folder **tidak** boleh dibagikan publik, dan aplikasi harus membaca/menulis **berkas yang
dibuat aplikasi sendiri** (scope `drive.file`, paling aman).

1. **Google Auth Platform → Get started** (<https://console.cloud.google.com/auth/overview>):
   isi *App name* `ADM PKKS`, *User support email* (akun belajar.id Anda), lalu **Audience**:
   - **Internal** — hanya akun di domain sekolah yang sama. Paling aman & **tanpa verifikasi Google**.
     Pilih ini bila guru memakai akun belajar.id satu domain.
   - **External** — bisa dipakai akun mana pun; perlu ditandai *Testing* + tambahkan akun guru sebagai
     **Test users** (maks. 100, token kedaluwarsa 7 hari), atau *Publish* (status "In production").
   Centang persetujuan *Google API Services User Data Policy* → **Continue → Create**.
2. **Data Access → Add or remove scopes** → tambahkan:
   - `https://www.googleapis.com/auth/drive.file` (wajib — untuk menyimpan arsip bersama)
   - `https://www.googleapis.com/auth/drive.readonly` (untuk melihat isi folder pada menu Drive)
   - `https://www.googleapis.com/auth/drive` (hanya bila folder arsip berada di luar folder buatan
     aplikasi; scope ini *restricted* sehingga muncul peringatan "Google belum memverifikasi aplikasi")
   → **Update → Save**.
3. **Clients → Create client**:
   - *Application type*: **Web application**
   - *Authorized JavaScript origins*:
     - `https://adm-pkks.vercel.app`
     - `http://localhost:5173` (untuk uji lokal)
   - *Authorized redirect URIs*: **kosongkan** (aplikasi ini memakai GIS token flow di browser, bukan
     redirect).
   - **Create**, lalu salin **Client ID** (`…….apps.googleusercontent.com`). Client *secret* tidak
     diperlukan di aplikasi ini — jangan menempelkannya di mana pun.
4. Di aplikasi: **Drive → OAuth Client ID (opsional)** → tempel → **Simpan** → **Hubungkan akun Google** →
   pilih akun belajar.id → **Izinkan**. Bila muncul **"Google belum memverifikasi aplikasi ini"**, klik
   **Advanced → Go to ADM PKKS (unsafe)** — wajar untuk aplikasi buatan sendiri.
5. Buka **Pengaturan → Data & cadangan → Penyimpanan bersama**, pilih **Google Drive**, tempel Client ID
   (sudah tersimpan) dan **ID/tautan folder** arsip, lalu **Simpan ke penyimpanan bersama**. Sejak itu
   setiap penyimpanan menulis satu berkas `arsip-adm-pkks.json` di folder tersebut, sehingga pengawas
   membuka arsip yang sama.

---

## Kalau akun belajar.id tidak diizinkan membuka Cloud Console

Pilihan yang sah, urut dari paling mudah:

1. **Minta admin domain** menyalakan *Apps → Additional Google services → Google Cloud* untuk OU guru, atau
   meminta admin membuatkan project + API key/Client ID untuk sekolah.
2. **Pakai akun Google pribadi** (Gmail) hanya untuk membuat API key/Client ID. Kredensial itu tetap bisa
   membaca folder Drive sekolah yang dibagikan ke "siapa saja dengan link", dan pada langkah OAuth guru
   tetap memilih **akun belajar.id** saat menekan "Hubungkan akun Google". Yang perlu diingat: bila
   OAuth client bertipe *External* + *Testing*, daftarkan akun guru sebagai **Test users**.
3. **Mulai tanpa API sama sekali**: unggah berkas langsung lewat menu **Arsip → Tambah dokumen**, atau
   tempel tautan Drive per dokumen. Arsip bersama tetap bisa dipakai lewat opsi
   **Database (Worker/PHP)** di *Pengaturan → Data & cadangan* — tanpa Google Cloud sama sekali.

---

## Galat yang sering muncul

| Pesan | Penyebab | Perbaikan |
| --- | --- | --- |
| `The API key is restricted` / `requests-from-referer-…-are-blocked` | *Application restrictions* API key tidak memuat alamat situs | Tambahkan `https://adm-pkks.vercel.app/*` di *Websites* |
| `Google Drive API has not been used in project …` | Langkah 2 dilewati | Enable Google Drive API |
| `403 insufficientPermissions` saat menyimpan | Token hanya `drive.readonly` | Hubungkan ulang setelah scope `drive.file` ditambahkan di *Data Access* |
| `Access blocked: … has not completed the verification process` | App *External* masih *Testing* dan akun belum jadi test user | Tambahkan akun sebagai **Test users**, atau **Publish app** |
| `redirect_uri_mismatch` | Ada isi di *Authorized redirect URIs* | Kosongkan; aplikasi ini tidak memakai redirect |
| `idpiframe_initialization_failed` | Cookie pihak ketiga diblokir / origin tidak terdaftar | Tambahkan origin persis (`https://` tanpa garis miring di akhir), izinkan cookie |
| Menu Drive kosong padahal folder berisi | Folder tidak dibagikan atau API key dibatasi | Ulangi Langkah 4, cek *Share → Anyone with the link* |

---

## Keamanan

- API key & Client ID hanya disimpan di `localStorage` peramban, tidak dikirim ke server aplikasi.
- Jangan pakai komputer bersama tanpa menghapus data setelah selesai (**Pengaturan → Privasi**).
- Jangan pernah menempel **Client secret** — aplikasi ini tidak membutuhkannya.
- Cabut akses kapan saja di <https://myaccount.google.com/permissions>.
