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

## Langkah 0 — Pastikan Cloud Console bisa dibuka

1. Buka <https://console.cloud.google.com> di jendela **incognito** (agar tidak memakai akun Gmail pribadi).
2. Masuk dengan akun belajar.id.

### Kalau muncul "Google Cloud access blocked" (wajib 2SV)

Sejak **20 Oktober 2026** Google menolak membuka Cloud Console bagi akun Cloud Identity/Workspace
(non-SSO) yang **belum mengaktifkan verifikasi 2 langkah (2SV)**. Ini bukan error aplikasi, dan bukan
sesuatu yang bisa dilewati dari sisi ADM PKKS. Ada tiga jalan keluar:

| Pilihan | Caranya | Cocok untuk |
| --- | --- | --- |
| **A. Minta admin domain** (jalur resmi) | Super admin membuka *Admin console → Security → Authentication → 2-step verification*, mencentang **Allow users to turn on 2-Step Verification**, lalu **Save**. Setelah itu guru menyalakan 2SV di <https://myaccount.google.com/signinoptions/twosv> dan menunggu beberapa menit | Ketika halaman menampilkan **"Verifikasi 2 Langkah tidak diizinkan untuk akun ini"** — artinya kebijakan domain yang memblokir, bukan akun Anda |
| **B. Pakai arsip bersama tanpa Google Cloud** (bisa dikerjakan sendiri sekarang) | Pasang **Worker arsip** 5 menit: lihat [`worker-arsip-sekolah.js`](worker-arsip-sekolah.js) → lalu *Pengaturan → Data & cadangan → Penyimpanan bersama → Database / API sendiri*. Alternatif lain: `docs/server-arsip-sekolah.mjs` (Node) atau snippet PHP di aplikasi | Ingin arsip sekolah terbaca pengawas hari ini, tanpa menunggu admin |
| **C. Kredensial dari akun Gmail pribadi** | Buat project + API key/Client ID dari akun Gmail pribadi; folder Drive sekolah tetap terbaca karena dibagikan "siapa saja dengan link" | Ingin tetap memakai Google Drive dan punya akun Gmail sendiri |

### Layar "Google Auth Platform not configured yet" (Client ID belum bisa dibuat)

Halaman **Google Auth Platform → Clients** masih kosong sampai wizard-nya dijalankan sekali:

1. Klik **Get started**.
2. **App information** — *App name* `ADM PKKS`, *User support email* akun pembuat project.
3. **Audience** — pilih **External** untuk akun Gmail pribadi (Internal hanya untuk domain Workspace).
4. **Contact information** — email yang sama.
5. Centang *I agree to the Google API Services: User Data Policy* → **Continue** → **Create**.
6. **Data Access → Add or remove scopes** → centang
   `…/auth/drive.file` (menyimpan arsip) dan `…/auth/drive.readonly` (membaca folder) → **Update → Save**.
7. **Clients → Create client** → *Application type* **Web application** → *Authorized JavaScript origins*:
   `https://adm-pkks.vercel.app` (tanpa garis miring) → *Authorized redirect URIs* **dikosongkan** → **Create**.
8. Salin **Client ID**, tempel di aplikasi, tekan **Hubungkan akun Google**. Bila muncul peringatan
   "belum diverifikasi" → **Advanced → Go to ADM PKKS (unsafe)**.
9. **Audience** → tambahkan akun Anda ke **Test users**, atau **Publish app** agar token tidak kedaluwarsa 7 hari.

### Kalau memakai akun Google lain (mis. Gmail pribadi) — berhasil sampai "New Project"

Layar **New Project** yang muncul (dengan peringatan *"You have 11 projects remaining in your quota"*) berarti
akun itu **sudah boleh** membuat project. Lanjut seperti ini:

1. **Project name**: `ADM PKKS Sekolah` (abaikan Project ID otomatis, mis. `red-button-517202-p2`).
2. **Parent resource**: biarkan **No organization** → **Create** → tunggu beberapa detik sampai nama project
   muncul di dropdown paling atas. **Pastikan project baru itu yang terpilih** — sering kali Console kembali
   ke project lama (mis. *Default Gemini Project*), dan API key yang dibuat jadi milik project yang salah.
3. **Aktifkan API** — buka <https://console.cloud.google.com/apis/library/drive.googleapis.com> →
   **Enable**. Tunggu sampai status berubah menjadi *API Enabled*.
4. **Buat API key** — <https://console.cloud.google.com/apis/credentials> → **Create credentials → API key**
   → salin `AIza…` → **Edit API key** → *API restrictions*: **Google Drive API**;
   *Application restrictions*: **Websites** → tambahkan
   `https://adm-pkks.vercel.app/*` dan (opsional untuk uji lokal) `http://localhost:5173/*` → **Save**.
   Propagasi pembatasan bisa 1–5 menit; kalau langsung gagal, tunggu lalu coba lagi.
5. **Folder Drive** — folder bisa milik akun belajar.id, tidak harus akun pembuat API key:
   *Bagikan → General access → Anyone with the link → Viewer* → **Copy link**
   (`https://drive.google.com/drive/folders/…`).
6. **Di aplikasi** — menu **Drive** → tempel **API key** + **tautan folder** → **Simpan & lanjut** →
   pilih berkas → **Impor ke arsip**. Uji juga dari perangkat lain / mode incognito untuk memastikan arsip
   terbaca.

**Kalau ingin arsip tersimpan otomatis ke Drive (bukan hanya impor),** OAuth Client ID pada akun Gmail
pribadi tetap bisa dipakai — yang penting akun yang menekan "Hubungkan akun Google" adalah akun yang punya
akses ke folder arsip:

- **Google Auth Platform → Get started**: *App name* `ADM PKKS`, *Audience* **External**,
  tambahkan akun Gmail pembuat sebagai **Test users** (atau **Publish app** agar token tidak kedaluwarsa
  7 hari) → simpan.
- **Data Access** → tambahkan `…/auth/drive.file` (+ `…/auth/drive.readonly` bila arsip berada di folder
  yang dibuat manual) → **Update → Save**.
- **Clients → Create client → Web application** → *Authorized JavaScript origins*:
  `https://adm-pkks.vercel.app` (+ `http://localhost:5173`) → **Create** → salin **Client ID**
  (`…apps.googleusercontent.com`). **Redirect URI dikosongkan.** Client *secret* tidak dipakai.
- Tempel Client ID di **Pengaturan → Data & cadangan → Penyimpanan bersama** (penyedia *Google Drive*),
  tekan **Hubungkan akun Google** → **Izinkan**. Bila muncul *"Google belum memverifikasi aplikasi ini"* →
  **Advanced → Go to ADM PKKS (unsafe)** — normal untuk aplikasi buatan sendiri.

> **Peringatan kuota project.** Akun itu menyisakan **11 project**. Jangan membuat project baru setiap kali
> mengulang langkah — pakai project yang sama. Kalau kuota habis: **Manage Quotas** → hapus project yang
> tidak dipakai (*project → Settings → Shutdown*), atau minta kenaikan kuota.
>
> **Catatan kepemilikan.** Kredensial menempel pada akun pembuatnya. Simpan Client ID/API key di catatan
> sekolah, jangan hanya di peramban satu komputer; bila akun pembuat tidak lagi dipakai, buat kredensial
> baru di project yang sama.

> **Kondisi di lapangan:** bila halaman 2SV menampilkan *"Verifikasi 2 Langkah tidak diizinkan untuk akun
> ini"*, opsi A adalah satu-satunya cara memakai Google Cloud dengan akun belajar.id — 2SV **tidak bisa**
> dinyalakan sendiri. Selama itu belum dibuka admin, gunakan opsi **B** agar arsip sekolah tetap jalan.

Catatan teknis untuk admin:

- Penegakan 2SV berlaku untuk **Cloud Console & Firebase Console**, tidak memengaruhi Gmail/Drive/Classroom.
- Organisasi Cloud Identity non-SSO yang dibuat sebelum 3 Agustus 2026 masih dapat **perpanjangan sekali
  selama 90 hari**: Cloud Console → **Organizations** → pilih organisasi → **Extend by 90 days**.
- Kebijakan 2SV Workspace yang sudah *enforced* oleh admin domain otomatis **diakui** oleh Google Cloud.
- Bila akun sudah mengaktifkan 2SV tetapi Console tetap memblokir (kasus "2SV sudah aktif tapi tetap
  diblokir"), lakukan verifikasi ulang di perangkat/jaringan yang biasa dipakai, lalu coba lagi beberapa
  menit kemudian; kalau tetap gagal, gunakan pilihan B/C.

### Kalau muncul pesan lain

- **Halaman kosong / project gagal dibuat** → layanan *Google Cloud* untuk domain sekolah dimatikan oleh
  admin Google Workspace dinas/sekolah. Hanya **super admin** domain yang bisa menyalakan:
  *Admin console → Apps → Additional Google services → Google Cloud → On for everyone*.
  Praktisnya: ajukan ke admin dinas, atau pakai akun Gmail pribadi (lihat bagian alternatif di bawah).
- **"You don't have permission"** → akun belajar.id hanya diberi akses Workspace biasa, bukan Cloud.
  Sama seperti di atas: minta admin, atau pakai akun Gmail pribadi.
- **Bisa masuk dan tombol "Create project" aktif** → lanjut ke Langkah 1.

> Catatan penting: banyak domain belajar.id membatasi Cloud Console untuk guru/siswa (2SV, Google Cloud
> dimatikan, atau tanpa izin). Kalau demikian, **tidak ada pengaturan di aplikasi yang bisa mengakalinya** —
> tetap butuh 2SV aktif atau persetujuan admin domain.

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

**Paling cepat (tanpa menunggu siapa pun): pasang Worker arsip sekolah.**

1. Buka <https://dash.cloudflare.com> → **Workers & Pages → Create → Worker** → beri nama
   `arsip-sdn-klumprit-04` → **Deploy**.
2. **Edit code** → tempel seluruh isi `docs/worker-arsip-sekolah.js` → **Deploy**.
3. **Settings → Variables and Secrets**:
   - **KV namespace binding**: Variable name `ARSIP` → pilih/buat namespace.
   - **Secret** `SECRET`: kunci rahasia panjang (mis. `openssl rand -hex 24`).
   - Opsional **Variable** `NAMA_SEKOLAH` = `SD Negeri Klumprit 04`.
4. Salin alamat Worker (`https://arsip-….workers.dev`). Buka di peramban untuk melihat **panel arsip**
   (jumlah dokumen, waktu simpan, tombol unduh cadangan) — tautan ini yang bisa dikirim ke pengawas.
5. Di aplikasi: **Pengaturan → Data & cadangan → Penyimpanan bersama** → Penyedia
   **Database / API sendiri** → Alamat = URL Worker → Kunci akses = `SECRET` → **Simpan** →
   **Simpan ke penyimpanan bersama**. Buka di perangkat lain: arsip yang sama langsung tampil.

Protokolnya identik dengan opsi database di aplikasi (`GET ?kelas=<key>`, `PUT` + header
`X-Archive-Key`), sehingga tidak ada perubahan kode aplikasi. Alternatif server sendiri:
`docs/server-arsip-sekolah.mjs` (Node, jalankan dengan `ARSIP_SECRET=… node docs/server-arsip-sekolah.mjs`).

Pilihan lain yang sah, urut dari paling mudah:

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
| **Google Auth Platform not configured yet** | Wizard OAuth belum pernah dijalankan di project ini | Klik **Get started** dan isi identitas aplikasi (lihat bagian di atas) |
| `redirect_uri_mismatch` | Ada isi di *Authorized redirect URIs* | Kosongkan; aplikasi ini tidak memakai redirect |
| **Google Cloud access blocked** (2SV) | Akun belum mengaktifkan verifikasi 2 langkah, atau kebijakan domain melarang | Aktifkan 2SV di <https://myaccount.google.com/signinoptions/twosv>; bila diblokir domain, minta admin menyalakan *Allow users to turn on 2-Step Verification* |
| `idpiframe_initialization_failed` | Cookie pihak ketiga diblokir / origin tidak terdaftar | Tambahkan origin persis (`https://` tanpa garis miring di akhir), izinkan cookie |
| Menu Drive kosong padahal folder berisi | Folder tidak dibagikan atau API key dibatasi | Ulangi Langkah 4, cek *Share → Anyone with the link* |

---

## Keamanan

- API key & Client ID hanya disimpan di `localStorage` peramban, tidak dikirim ke server aplikasi.
- Jangan pakai komputer bersama tanpa menghapus data setelah selesai (**Pengaturan → Privasi**).
- Jangan pernah menempel **Client secret** — aplikasi ini tidak membutuhkannya.
- Cabut akses kapan saja di <https://myaccount.google.com/permissions>.
