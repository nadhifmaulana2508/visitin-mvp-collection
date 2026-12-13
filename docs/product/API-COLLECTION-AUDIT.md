# Audit API Collection

**Tanggal audit:** 13 Desember 2026  
**Status:** Kontrak Collection belum lengkap untuk integrasi empat lini

## Ringkasan

Dokumentasi `docs/API_POSTMAN.md` mendokumentasikan login dummy, prospek, pipeline prospek, master data, dan upload. Dokumen itu tidak memuat kontrak API Hapus Buku, BE, FE, SC, atau API Collection Monbis. Base URL lokal yang ditulis (`/kunjungan-ao/api/`) juga berbeda dari path lokal aplikasi yang dipakai sekarang (`/visitin-ao/`), sehingga detail autentikasi dan environment pada dokumen tersebut perlu dikonfirmasi sebelum dianggap kontrak terkini.

Kode PHP menyediakan satu rangkaian endpoint `ao_credit_portfolio_*` untuk kelolaan AO Kredit. Implementasi lokal membatasi DPD closing pada 0–30 hari dan baki debet positif, tetapi tidak menyebut lini SC. Hak aksesnya untuk `AO_KREDIT`, developer, dan superuser; belum sesuai untuk AO Remedial. Endpoint ini belum cukup untuk menyimpulkan kontrak SC Monbis tanpa konfirmasi.

Belum ada dasar kontrak yang aman untuk mengganti seluruh fixture pada UI. Endpoint dan field berikut hanya dicatat sebagai temuan dari implementasi PHP, bukan asumsi bahwa semuanya adalah API Collection final.

Untuk data PH lokal, Visitin memiliki endpoint `collection_ph_list` dan rangkaian endpoint kunjungan. Semuanya hanya aktif pada localhost ketika `COLLECTION_PH_LOCAL_DATA_ENABLED=true`, memakai sesi PHP dan izin menu Hapus Buku, serta menyimpan kunjungan di database aplikasi Visitin. Daftar, rekap, detail, riwayat, create, dan foto dibatasi server-side: Pusat mendapat semua kantor, Korwil mendapat kantor di wilayahnya, dan user cabang mendapat kantor sendiri. Ini implementasi lokal Visitin, bukan kontrak API Monbis.

### Semantik filter tanggal dan kantor

- Filter kantor hanya menampilkan pilihan dalam cakupan akun. Backend memvalidasi pilihan kantor dan tetap menerapkan batas Pusat/Korwil/cabang pada query.
- Filter Korwil memakai pemetaan terpusat di `api/helpers/collection_office_filter.php`: Semarang Raya `001–007`, Solo Raya `008–014`, Banyumas Raya `015–021`, dan Pekalongan Raya `022–028`. Ubah rentang/label pada helper itu; daftar kode kantor dibuat dari batas awal dan akhir.
- Rekap kunjungan PH memakai `created_at` dengan rentang `created_from`/`created_to`; pintasan **Hari ini** mengisi kedua tanggal dengan tanggal lokal hari ini.
- Snapshot portofolio memakai `closing_date` pada hari terakhir bulan yang dipilih dan `harian_date` pada tanggal harian, default hari ini. UI lokal mengirim akhir bulan untuk Closing dan server menolak tanggal Closing yang bukan tanggal terakhir bulan.
- Workbook PH tidak menyimpan timestamp snapshot. Atas keputusan produk, impor lokal menandai dataset saat ini dengan `created = 2026-11-30` sebagai snapshot Closing; filter Created daftar PH membaca tanggal tersebut. Ini metadata snapshot yang diberikan untuk impor, bukan tanggal dari kolom workbook.
- BE/FE belum memiliki sumber data dan kontrak tanggal di UI/API baru. Filter tanggal operasional untuk lini itu menunggu kontrak, agar nilai simulasi tidak dianggap sebagai posisi rekening aktual.

## Sumber yang diperiksa

- `docs/API_POSTMAN.md`
- `api/index.php` dan `api/routers/ao_credit_portfolio.php`
- `api/controllers/AoCreditPortfolioController.php`
- `api/controllers/AuthController.php` dan `api/middlewares/AuthMiddleware.php`
- `docs/product/PRD.md` dan `docs/product/PRD-UI-Penagihan.md`

## Endpoint yang ditemukan

| Action | Method | Isi yang terlihat di kode | Batas untuk Collection |
|---|---|---|---|
| `collection_ph_list` | GET | Daftar PH lokal, pencarian, filter `korwil`, `kode_kantor`, dan `created` (default `2026-11-30`), pagination, ringkasan, daftar filter, dan label cakupan. | Hanya localhost dengan flag aktif. Cakupan Pusat/Korwil/cabang ditegakkan di query; pilihan Korwil/kantor divalidasi terhadap cakupan yang sama. `created` menunjuk snapshot Closing dataset PH saat ini. |
| `collection_ph_visit_list` | GET | Rekap kunjungan PH, pencarian, filter Korwil/kantor/petugas, `created_from`/`created_to`, ringkasan, pagination, dan pilihan filter. | Tanggal memakai `created_at`. Filter Korwil/kantor dan pilihan hasil dibatasi sesuai cakupan sesi. |
| `collection_ph_visit_history` | GET | Riwayat kunjungan suatu nomor rekening PH dengan pagination. | Rekening harus terlihat dalam cakupan sesi; setiap catatan juga difilter ulang dengan cakupan yang sama. |
| `collection_ph_visit_detail` | GET | Detail hasil kunjungan berdasarkan ID catatan. | ID di luar cakupan menghasilkan tidak ditemukan. |
| `collection_ph_visit_create` | POST | Membuat hasil kunjungan; identitas pembuat dan data rekening diambil ulang dari sesi/database. | Validasi enum, janji bayar kondisional, koordinat, dan foto dilakukan server-side. Tidak ada operasi update pada catatan. |
| `collection_ph_visit_photo` | GET | Menyajikan foto hasil kunjungan. | Foto hanya dapat diambil melalui sesi dan cakupan rekening yang sama. |
| `ao_credit_portfolio_list` | GET | Daftar, ringkasan, filter closing_date, harian_date, kode_kantor, pencarian, dan pagination. Query membatasi DPD closing 0-30 hari dan baki debet positif. | UI SC memakai implementasi lokal ini, bukan kontrak Monbis final; hanya akses AO Kredit/developer/superuser. Database lokal belum memiliki tabel sumber nominatif, jadi endpoint mengembalikan 503 sampai sumber tersedia. |
| `ao_credit_portfolio_detail` | GET | Parameter `no_rekening`; mengembalikan `portfolio`, `activities`, dan `filters`. | Masih memakai query daftar AO Kredit yang sama. Riwayat tidak memiliki kontrak terpisah. |
| `ao_credit_portfolio_save_activity` | POST | Menambah aktivitas AO Kredit ke tabel `ao_credit_portfolio_activities`. | Hanya create; tidak ada update/delete. Respons tidak mengembalikan ID aktivitas untuk operasi lanjutan. |
| `ao_credit_portfolio_save_pipeline` | POST | Menyimpan target pipeline kelolaan AO Kredit. | Bukan operasi Collection yang dibutuhkan UI ini. |
| `whoami` | GET | Mengembalikan identitas, `role`, dan `permissions`; auth middleware menerima cookie sesi/token. | Dapat dipakai untuk identitas bila dikonfirmasi sebagai kontrak frontend, tetapi bukan izin data/aksi per lini. |

### Rincian `ao_credit_portfolio_list`

Parameter yang dibaca implementasi:

- `closing_date` dan `harian_date`, format `YYYY-MM-DD`.
- `search`, `ao_employee_id`, `kode_kantor`, `no_rekening`.
- `page` dan `limit` (default page 1, limit 20; limit dijepit ke 10–50).

Respons yang terlihat di implementasi memiliki `data.items`, `data.summary`, `data.filters`, dan `data.pagination`. Field item mencakup `no_rekening`, `nama_nasabah`, `kode_kantor`, `branch_name`, `alamat`, `kode_ao`, `ao_employee_id`, `nama_ao`, `tgl_jatuh_tempo`, `bd_closing`, `dpd_closing`, `bucket_awal`, `bd_sekarang`, `dpd_sekarang`, `tunggakan_pokok_skrg`, `tunggakan_bunga_skrg`, `totung_skrg`, `bucket_sekarang`, data transaksi, status pembayaran/pergerakan, dan target pipeline.

Controller mengakses `Database::getDpk()`. Dokumen yang ada tidak menjelaskan apakah sumber ini merupakan layanan Monbis, sumber DPK lokal, atau kontrak yang akan dipakai oleh frontend Collection.

### Rincian `ao_credit_portfolio_save_activity`

Field yang dibaca controller:

- Wajib: `no_rekening`, `jenis_tindakan`, `keterangan`.
- Opsional: `kode_kantor`, `kode_ao`, `ao_employee_id`, `kode_tindakan`, `lokasi_tindakan`, `orang_ditemui`, `nominal_janji`, `tanggal_janji`, `latitude`, `longitude`, `geo_address`, `foto_base64`, `foto_mime_type`.

Controller menyimpan baris baru saja. `jenis_tindakan` belum divalidasi terhadap daftar enum. Respons sukses mengembalikan `foto_path`, bukan ID aktivitas. Kode mengakses `latitude` dan `longitude` secara langsung ketika menyimpan, sehingga contoh payload lengkap dan perilaku saat field tidak dikirim perlu dikonfirmasi sebelum client dibangun.

## Kontrak yang masih diperlukan

Mohon dokumentasi OpenAPI/Postman dan contoh payload aktual untuk:

1. **Hapus Buku untuk integrasi Monbis:** endpoint list/detail/riwayat/create/update aktivitas dan aturan baca/tulis. Cakupan baca lokal yang disepakati adalah Pusat semua PH, Korwil semua kantor di wilayahnya, dan user cabang hanya kantor sendiri; backend lokal saat ini menerapkan batas tersebut untuk daftar dan ringkasan.
2. **BE dan FE:** endpoint atau filter resmi, response list/detail, field DPD dan nilai saldo, pagination, pencarian, serta cara merepresentasikan rekening yang sama pada FE dan antrean prioritas BE.
3. **SC:** konfirmasi apakah `ao_credit_portfolio_*` memang kontrak SC; definisi batas 0 dan 30, tanggal snapshot, sumber data, dan aturan cakupan AO Kredit.
4. **Identitas rekening:** primary key stabil untuk detail, riwayat, create/update, dan pencocokan item BE/FE. Konfirmasi bahwa `no_rekening` adalah identifier yang boleh dipakai oleh API.
5. **Aktivitas:** endpoint history/create/update, ID aktivitas, enum jenis tindakan/hasil, field wajib/opsional, aturan nominal/tanggal janji, field untuk update, batas edit, dan perilaku error/validasi.
6. **Lampiran/lokasi:** apakah foto, GPS, alamat lokasi, dan orang yang ditemui dipakai; format, batas ukuran, alur upload, serta perilaku ketika izin perangkat ditolak.
7. **Izin API:** bentuk permission per lini dan per aksi, cakupan cabang/wilayah/penugasan, serta contoh respons 401/403. `whoami.permissions` saja belum menjelaskan izin baca/tulis Collection.
8. **Dashboard:** endpoint dan field antrean AO/ringkasan pimpinan, atau konfirmasi bahwa dashboard tidak termasuk integrasi tahap ini.
9. **Transport autentikasi:** konfirmasi API frontend memakai same-origin cookie/sesi PHP dan path aplikasi lokal. Jangan kirim app token SSO dari browser.

Untuk tiap endpoint, contoh minimal yang dibutuhkan: request sukses, response sukses termasuk nullability, response kosong, validasi 400, tanpa sesi 401, tanpa izin 403, serta satu kasus identifier/cakupan data yang ditolak.

## Keputusan integrasi saat ini

- Fixture React belum diganti karena kontrak untuk empat lini belum tersedia.
- ao_credit_portfolio_list dipakai sementara oleh halaman SC karena tersedia di kode lokal dan sesuai batas 0-30 yang disepakati; ini belum membuktikan bahwa endpoint tersebut API Monbis final. Data tidak ditampilkan bila tabel sumber belum ada.
- Jangan mengarahkan AO Remedial atau Hapus Buku ke endpoint AO Kredit.
- Untuk empat lini Collection umum, jangan mengirim create/update dari form pratinjau sampai kontrak tersedia. Alur PH memiliki implementasi create lokal tersendiri; implementasi ini belum terhubung ke Monbis dan belum menyediakan update.
- Prototipe tetap hanya disajikan pada host lokal; data contoh tidak boleh menjadi fallback production.
- Form, hasil, rekap, dan riwayat kunjungan PH kini membaca/menyimpan catatan ke database Visitin lokal melalui endpoint di atas. Pengguna melihat catatan bersama hanya di dalam cakupan kantor yang diberikan server. Migrasi menambah tabel `collection_ph_visits`; jalankan `php database/run_migration_collection_ph_visits.php` pada database lokal sebelum menggunakan alur ini.
