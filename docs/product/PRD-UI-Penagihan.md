# PRD UI Visitin — Penagihan / Collection

**Status:** Draft diskusi · prototipe UI awal tersedia  
**Versi:** 0.1  
**Fokus MVP pertama:** empat lini Penagihan / Collection  
**Business PRD:** [`PRD.md`](PRD.md)

## 1. Ringkasan

Modernisasi UI Visitin menjadi aplikasi React + Vite yang memakai komponen shadcn/ui. Backend, sesi, dan API tetap ditangani PHP. MVP pertama mencakup empat lini Collection: Hapus Buku, BE, FE, dan SC. Setiap lini akan memiliki akses ke daftar, detail debitur, aktivitas, dan riwayat sesuai data serta izin yang disediakan API.

Nama serta logo Visitin dipertahankan. Sistem visual memakai permukaan netral dan aksen biru. UI harus nyaman dipakai pada ponsel, tablet, dan desktop.

## 2. Fakta sistem saat ini

- Halaman aplikasi dirender dengan React + Vite melalui `index.php`; `.htaccess` mengarahkan route aplikasi ke front controller.
- Halaman PHP lama, Bootstrap, dan aset FE globalnya sudah dihapus. PHP tetap menangani sesi, autentikasi, API, RBAC, dan database.
- Build production dibuat ke `frontend/dist` dari source React di `frontend/src`.
- Integrasi data tiap lini tetap mengikuti kontrak dan izin yang disediakan API.
- Home saat ini menampilkan identitas pengguna dan pintasan menu sesuai akses RBAC; belum ada API antrean tugas atau ringkasan tim.
- Cakupan baca PH sudah diterapkan pada server: Pusat melihat semua kantor, Korwil kantor di wilayahnya, dan cabang hanya kantor sendiri. Create kunjungan memerlukan sesi serta izin menu Hapus Buku; kontrak Monbis PH tetap belum tersedia.

Fakta ini menjadi dasar pemisahan kebutuhan UI dari kebutuhan API dan proses bisnis.

## 3. Masalah dan tujuan

UI setiap halaman perlu memiliki bahasa visual dan interaksi yang seragam. Pekerjaan penagihan juga perlu mudah dilakukan di lapangan melalui ponsel, serta mudah dipantau melalui layar kantor.

Tujuan MVP:

1. Menyatukan empat lini Penagihan dalam satu sistem komponen shadcn/ui.
2. Mendukung pencarian, pemilihan debitur, pencatatan aktivitas, dan pemeriksaan riwayat pada lini yang tersedia.
3. Menyesuaikan tampilan untuk AO dan pimpinan sesuai jabatan serta izin.
4. Mempertahankan batas akses data menurut cabang, wilayah, dan penugasan remedial.
5. Menyediakan layout yang tidak terpotong dan dapat digunakan dengan sentuhan maupun keyboard.

## 4. Lini Penagihan

| Lini | Kriteria debitur | Pengguna/penanggung jawab | Catatan |
|---|---|---|---|
| Hapus Buku | Portofolio Hapus Buku (PH) | Pusat, Korwil, dan cabang mengikuti cakupan akses PH yang ada | Alur bisnis dirujuk dari [`PRD.md`](PRD.md). |
| BE | Lebih dari 180 hari tunggakan | AO Remedial | Subset prioritas dari debitur FE; DPD 180 masih masuk bucket FE. |
| FE | Semua debitur dengan tunggakan lebih dari 30 hari | AO Remedial | Cakupan FE meliputi subset BE >180; kedua tampilan berpotensi memuat debitur yang sama. |
| SC | 0–30 hari tunggakan | AO Kredit | AO Kredit menangani tindak lanjut awal. |

FE memuat seluruh debitur dengan tunggakan lebih dari 30 hari; debitur 180+ hari juga ditandai sebagai prioritas BE. Debitur yang sama dapat terlihat di kedua daftar dengan identitas rekening yang sama. Pada integrasi, sumber data/API tetap menjadi acuan angka tunggakan, identitas, dan status debitur.

## 5. Pengguna dan akses

| Pengguna | Cakupan data yang tercatat | Aksi UI |
|---|---|---|
| Pusat | Semua cabang | Melihat semua PH dan kunjungan; aksi tulis mengikuti izin yang disepakati |
| Korwil | Semua cabang di wilayah sendiri | Melihat PH dan kunjungan dalam wilayah; aksi tulis mengikuti izin yang disepakati |
| AO Remedial | Debitur yang masuk penugasan BE/FE | Baca dan catat/perbarui aktivitas sesuai izin API |
| AO Kredit | Debitur SC dengan tunggakan 0–30 hari | Baca dan lakukan aktivitas sesuai izin API |
| User cabang/AO pada Hapus Buku | Semua PH dan kunjungan di kantor sendiri | Baca; catat kunjungan mengikuti izin |

API menjadi sumber otoritatif untuk cakupan data dan izin aksi. Menyembunyikan tombol di UI bukan pengganti pemeriksaan izin pada server.

## 6. Ruang lingkup

### Termasuk MVP pertama

- Fondasi React + Vite dan komponen shadcn/ui.
- Login dan shell aplikasi agar alur menuju Penagihan memakai sistem yang sama.
- Navigasi desktop dengan sidebar berkelompok, tablet dengan rail ringkas, dan ponsel dengan drawer.
- Sidebar desktop dapat dibuka dan diciutkan; rail tablet dan drawer ponsel tetap menampilkan menu aktif.
- Dashboard yang menyesuaikan jabatan: AO melihat agenda/tindak lanjut, pimpinan melihat ringkasan tim. Data yang belum disediakan API ditandai sebagai dependensi; UI tidak membuat angka atau aktivitas contoh seolah nyata.
- Pemilihan lini Penagihan: Hapus Buku, BE, FE, dan SC.
- Daftar dan detail debitur/rekening, pencatatan/perubahan aktivitas, serta riwayat aktivitas untuk lini yang menyediakan operasi tersebut.
- Lini umum yang belum punya kontrak memakai data pratinjau yang hanya aktif di lingkungan lokal/pengembangan. Daftar PH dan kunjungan PH memakai data database lokal Visitin.
- Kondisi memuat, kosong, gagal, berhasil, dan tanpa izin.
- Layout ponsel, tablet, dan desktop untuk semua layar dalam cakupan.

### Urutan produk

- **MVP 1 — Penagihan / Collection:** fondasi frontend, login, navigasi, dan layar empat lini. Alur PH sudah terhubung ke database Visitin lokal untuk daftar, detail rekening, create kunjungan, hasil, riwayat per rekening, dan rekap bersama. Integrasi Monbis serta lini BE/FE/SC menunggu kontrak data dan izin.
- **MVP 2 — Prospek:** input, daftar, detail, tindak lanjut, dan laporan prospek.
- **MVP 3 — Pipeline:** daftar pipeline, detail, tahap proses, dan pemantauan SLA.
- Janji Bayar mandiri, kunjungan umum, mapping, nominatif, kelolaan AO, serta laporan lain perlu diposisikan bersama cakupan collection saat pembahasan MVP 1 dilanjutkan.
- Tabel `collection_ph_visits` adalah penyimpanan lokal Visitin untuk PH. Perubahan aturan Collection lain dan integrasi Monbis tetap menunggu kontrak yang disepakati.

## 7. Alur utama

1. Pengguna login melalui SSO dan masuk dengan sesi PHP yang sudah ada.
2. Dashboard menampilkan konteks Penagihan yang sesuai jabatan dan data yang tersedia.
3. Pengguna memilih Hapus Buku, BE, FE, atau SC sesuai aksesnya.
4. Pengguna membuka daftar debitur yang sudah dibatasi API menurut lini dan cakupan aksesnya.
5. Pengguna mencari/filter dengan field yang didukung kontrak API, lalu membuka detail debitur.
6. Jika API mengizinkan, pengguna mencatat atau memperbarui aktivitas.
7. Aktivitas yang tersimpan muncul pada riwayat debitur setelah data dimuat kembali.

## 8. Kebutuhan fungsional

| ID | Prioritas | Kebutuhan |
|---|---|---|
| UI-COL-01 | Must | Pengguna dapat memilih lini Hapus Buku, BE, FE, dan SC sesuai aksesnya. |
| UI-COL-02 | Must | Daftar setiap lini mengambil data dari API dan tidak menyajikan fixture sebagai data operasional. |
| UI-COL-03 | Must | Daftar dan detail mengikuti kategori, cakupan cabang/wilayah, serta penugasan yang ditentukan API. |
| UI-COL-04 | Must | Detail menampilkan field debitur/rekening yang tersedia pada kontrak API. |
| UI-COL-05 | Must | Form aktivitas hanya tersedia bagi pengguna dan data yang diizinkan API. |
| UI-COL-06 | Must | Aktivitas dapat dibuat atau diperbarui sesuai izin dan aturan API. |
| UI-COL-07 | Must | Detail menampilkan riwayat aktivitas tersimpan, urut terbaru terlebih dahulu. |
| UI-COL-08 | Must | Komponen daftar, detail, form, navigasi, dan state memakai sistem desain yang sama. |
| UI-COL-09 | Must | Semua layar mendukung ponsel, tablet, dan desktop tanpa overflow yang tidak disengaja. |
| UI-COL-10 | Must | Frontend menggunakan sesi/cookie PHP dan tidak menyimpan JWT SSO di `localStorage`. |
| UI-COL-11 | Should | Pencarian, filter, dan pagination hanya menampilkan pilihan yang didukung API. |
| UI-COL-12 | Should | Dashboard menampilkan antrean AO dan ringkasan tim pimpinan setelah sumber data tersedia. |

## 9. Kebutuhan UI responsif

- **Desktop:** sidebar tetap menampilkan grup menu dan lini Penagihan aktif; daftar dapat memakai tabel jika kolom tersedia dapat dibaca.
- **Tablet:** navigasi menjadi rail ringkas; konten dan toolbar menata ulang berdasarkan ruang yang tersedia.
- **Ponsel:** drawer menjadi navigasi utama; daftar debitur memakai kartu ringkas; filter dibuka dalam sheet; aksi utama mudah dijangkau.
- Form aktivitas dibagi dalam bagian yang jelas. Jika API menyediakan GPS/lampiran, UI meminta izin perangkat dengan penjelasan dan menyediakan keadaan gagal/tidak tersedia.
- Detail debitur menjaga identitas rekening, nama, cabang, dan status data utama terlihat saat pengguna berpindah ke bagian aktivitas/riwayat.
- Kontrol utama memiliki label, fokus keyboard yang terlihat, dan ukuran area sentuh yang nyaman.

Perlakuan akhir untuk tabel matrix akses, lampiran, lokasi, dan field aktivitas menunggu kontrak API serta review wireframe.

## 10. Batas teknis dan integrasi

- React/Vite menjadi frontend baru; komponen shadcn/ui disimpan dan dirawat di repository.
- PHP tetap melayani API, SSO, session, serta data. Frontend memakai API pada origin yang sama dan mengirim cookie sesi.
- Vite dev server perlu meneruskan request `/api` ke PHP lokal. Build production harus dapat dilayani Apache di path aplikasi saat ini tanpa mengganggu rute API, upload, atau deep link.
- Rute lama untuk halaman yang belum dimigrasikan tetap perlu berfungsi selama migrasi bertahap.
- **UI-first:** alur yang belum memiliki kontrak tetap menjadi pratinjau lokal, diberi label, dan tidak menjadi fallback production. Pengecualian PH memakai API PHP dan tabel Visitin lokal dengan flag environment yang hanya mengizinkan localhost.
- Integrasi Monbis untuk Collection umum dilakukan setelah kontrak data, izin, dan aktivitas disepakati. Endpoint PH lokal tidak dianggap sebagai kontrak Monbis.
- API Collection harus menyediakan kategori/segmentasi, daftar, detail, riwayat, create/update aktivitas, izin aksi, cakupan data, pagination/filter, dan format error per lini.
- API harus menyediakan nilai tunggakan dan identitas yang konsisten untuk entri FE/BE yang sama, serta data antrean SC; frontend tidak menghitung ulang segmentasi.
- Dashboard role-specific memerlukan sumber antrean untuk AO dan ringkasan tim untuk pimpinan. Endpoint/field sumber data belum tersedia pada home saat ini.
- API Monbis untuk data Penagihan akan disediakan kemudian; kontraknya belum tersedia di repository. Temuan endpoint yang sudah ada dicatat di [Audit API Collection](API-COLLECTION-AUDIT.md).

## 11. Kriteria penerimaan

- Pengguna dapat membuka empat lini Penagihan sesuai aksesnya.
- Daftar, detail, pencatatan/perubahan aktivitas, dan riwayat untuk setiap lini yang didukung API berjalan pada desktop, tablet, dan ponsel.
- Selama review UI lokal, setiap data contoh memiliki penanda yang jelas dan tidak digunakan pada production.
- Data BE, FE, dan SC muncul pada lini yang ditentukan API; keanggotaan BE/FE mengikuti aturan subset dan prioritas yang diberikan API.
- Referensi ukuran review mencakup lebar 360 px, 390 px, 768 px, 1024 px, dan 1366 px; konten tetap dapat diakses tanpa body horizontal overflow.
- API menolak permintaan baca/tulis di luar cakupan user, termasuk jika ID atau parameter request diubah.
- UI hanya menampilkan aksi sesuai izin API; hasil gagal dan tanpa izin menjelaskan apa yang perlu dilakukan.
- Jika API kosong/gagal/belum tersedia, layar menyatakan keadaan tersebut dan tidak menampilkan data dummy sebagai data riil.
- Form, dialog/sheet, filter, dan navigasi dapat digunakan dengan keyboard dan pointer/touch.
- Session login tidak bergantung pada token di `localStorage`.

## 12. Urutan MVP

Urutan ini sudah disepakati dalam diskusi.

1. **MVP 1 — Penagihan / Collection:** fondasi React/Vite, shadcn/ui, login/session, responsive shell, navigasi, dan UI empat lini; API Collection diintegrasikan setelah review UI dan kontraknya tersedia.
2. **MVP 2 — Prospek:** UI modul prospek setelah MVP 1.
3. **MVP 3 — Pipeline:** UI modul pipeline setelah MVP 2.

## 13. Keputusan terbuka

1. Apakah Pusat dan Korwil hanya melihat aktivitas, atau boleh mencatat/memperbarui aktivitas?
2. Field aktivitas final apa saja: jenis tindakan, hasil, catatan, janji bayar, waktu, lokasi, foto/lampiran, dan siapa yang ditemui?
3. Siapa pemilik API Collection dan kapan kontrak kategori/daftar/detail/aktivitas dapat diberikan?
4. Field pencarian, filter, pagination, dan identifier unik apa yang disediakan API untuk setiap lini?
5. Tiga ringkasan apa yang paling penting bagi pimpinan? AO sudah ditetapkan melihat agenda/tindak lanjut.
6. Apakah dashboard role-specific menjadi halaman pertama setelah login pada MVP 1, atau pengguna langsung membuka daftar Collection?
7. Apakah lampiran foto dan lokasi GPS wajib untuk aktivitas, opsional, atau tidak diperlukan?

## 14. Siap menuju desain layar ketika

- Hak baca dan tulis tiap jabatan disepakati.
- Prioritas BE dalam FE disepakati.
- Field aktivitas dan kebutuhan lampiran/lokasi diketahui.
- Kontrak API Collection atau fixture pengembangan yang diberi label sudah tersedia.
- Halaman pertama setelah login untuk MVP 1 disepakati.

Frontend tersedia di `frontend/`. Data lini umum tetap pratinjau sampai kontrak Collection tersedia. Data PH dibaca dari tabel lokal dan catatan kunjungannya persisten di database Visitin.

## Tambahan cakupan UI kunjungan

UI MVP 1 juga menyiapkan alur kunjungan lintas empat lini Penagihan:

- **Rekap kunjungan:** pencarian lokal dan filter lini/kode tindakan, daftar responsif, serta pintasan ke detail debitur dan kunjungan.
- **Detail kunjungan:** identitas rekening, waktu, lini, kode tindakan, lokasi, orang yang ditemui, catatan, janji bayar, lokasi/GPS, dan lampiran bila tersedia.
- **Form kunjungan:** pilih debitur, catat tindakan, lokasi/orang yang ditemui, keterangan, janji bayar kondisional, baca koordinat setelah tombol lokasi ditekan, dan pilih foto dari perangkat.
- Rute pratinjau memakai `/kredit/kunjungan`, `/kredit/kunjungan/:activityId`, dan `/kredit/:lineId/:debtorId/visit`. Alamat lama `/collection/...` dialihkan ke rute Hapus Buku atau Kredit yang sesuai.
- Rekap, detail, dan form hanya menggunakan data contoh/in-memory. Pemilihan foto hanya menampilkan nama file; tidak ada upload. Koordinat yang dibaca setelah pengguna menekan tombol juga hanya tinggal di sesi halaman.

Pilihan kode tindakan, pilihan lokasi/orang ditemui, serta aturan janji bayar/RKS mengikuti prototipe halaman PHP lama sebagai bahan wireframe. Itu belum menjadi kontrak Collection atau aturan bisnis final. Sebelum API dihubungkan, pemilik API perlu mengonfirmasi field, pilihan nilai, syarat per kode, hak ubah, skema GPS/foto, dan format waktu. Lihat [Audit API Collection](API-COLLECTION-AUDIT.md).

Alur PH menyediakan daftar rekening, detail rekening, form catat kunjungan, detail hasil, rekap bersama, dan riwayat per rekening. Server membatasi data untuk Pusat, Korwil, atau kantor cabang dan memakai identitas rekening dari database, bukan dari nilai bebas yang dikirim browser. Catatan tersimpan di Visitin lokal sehingga dapat dibaca petugas lain dalam cakupan yang sama. Update catatan belum tersedia; integrasi ke Monbis menunggu dokumentasi endpoint.

Alamat otomatis berdasarkan koordinat menunggu persetujuan provider reverse geocoding. Sampai provider dipilih, form menyimpan koordinat yang diminta pengguna tanpa mengirimkannya ke layanan pihak ketiga.

## Filter kantor dan tanggal Collection

- Setiap daftar Collection menampilkan filter kantor sesuai cakupan sesi: Pusat dapat memilih seluruh kantor, Korwil hanya kantor wilayahnya, dan pengguna cabang hanya kantornya. Cakupan akhir tetap ditegakkan backend.
- Daftar PH dan rekap kunjungan menyediakan filter Korwil yang mempersempit daftar kantor. Satu helper memetakan rentang kantor ke Semarang Raya `001–007`, Solo Raya `008–014`, Banyumas Raya `015–021`, dan Pekalongan Raya `022–028`.
- Rekap kunjungan memakai tanggal **Dibuat** dari `created_at`, dengan rentang tanggal dan pintasan **Hari ini**.
- Daftar posisi debitur yang menyediakan snapshot menampilkan **Closing** di tanggal terakhir bulan terpilih dan **Harian** dengan default hari ini. Periode Closing default ke akhir bulan sebelumnya, mengikuti pola Monbis.
- Daftar PH menyimpan filter **Created** sebagai tanggal snapshot Closing. Untuk dataset PH saat ini, tanggal yang dipakai **2026-11-30**; tanggal tersebut metadata impor yang disepakati, bukan timestamp di workbook.
- Filter Closing/Harian operasional untuk BE dan FE menunggu kontrak API dan sumber snapshotnya. UI tidak menyaring fixture dengan tanggal rekaan.

## Tambahan keputusan shell UI

- Arah visual memakai gaya Vercel yang netral dengan aksen biru dan komponen shadcn/ui, konsisten untuk daftar, detail, rekap, dan form kunjungan.
- Pengguna dapat memilih tema terang, gelap, atau mengikuti sistem perangkat. Preferensi tema boleh disimpan di browser; token dan kredensial tetap hanya di sesi/cookie PHP.
- Menu profil menampilkan nama, jabatan, unit kerja, dan kelompok jabatan yang sudah tersedia pada konteks sesi PHP. Field yang belum diberikan sesi tidak direka.
- Logout memakai endpoint PHP yang telah tersedia: `POST /api/?action=logout`. Setelah sesi dihapus, browser memuat ulang halaman login.
