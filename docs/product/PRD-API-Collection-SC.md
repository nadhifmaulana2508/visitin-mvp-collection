# PRD — API Portofolio Collection SC

**Status:** Draft untuk review  
**Versi:** 0.1  
**Ruang lingkup:** API baca daftar dan rekap debitur SC dengan pilihan nominal  
**Pemilik implementasi yang diusulkan:** Bank API  
**Referensi terkait:** [`PRD-UI-Penagihan.md`](PRD-UI-Penagihan.md), [`API-COLLECTION-AUDIT.md`](API-COLLECTION-AUDIT.md)

Untuk rancangan endpoint gabungan detail debitur serta list BE/FE/SC, lihat [`PRD-API-Collection-Kredit.md`](PRD-API-Collection-Kredit.md). Dokumen ini menyimpan aturan dan keputusan khusus SC.

## 1. Ringkasan

Visitin membutuhkan sumber data API untuk menu **Collection SC** (`/collection/sc`). API menyajikan daftar debitur yang berada pada rentang `hari_menunggak` 0–30 di snapshot closing, lalu membandingkan baki debet rekening tersebut dengan snapshot actual.

Halaman laporan Monbis `report_realisasi_ao` menjadi referensi sumber dan konteks datanya. Baki debet adalah basis yang terlihat pada referensi; API juga perlu mendukung pilihan `saldo_bank` atau `baki_debet` seperti halaman Monbis lainnya. Kebutuhan mencakup daftar debitur dan rekap. Endpoint, payload final, dan kebijakan akses masih perlu disepakati sebelum implementasi.

PRD ini menetapkan kebutuhan produk API. Dokumen ini tidak meminta perubahan UI atau implementasi kode.

## 2. Kondisi saat ini

- Halaman SC Visitin memakai action lokal `ao_credit_portfolio_list` melalui sesi PHP.
- Implementasi lokal memakai `AoCreditPortfolioController`, membaca sumber DPK melalui koneksi aplikasi, dan membatasi cohort closing ke DPD 0–30 serta baki debet positif.
- Audit kode mencatat izin endpoint lokal tersebut belum membuktikan kebijakan akses Collection SC/Monbis yang final, dan sumber snapshot belum selalu tersedia di database lokal.
- Monbis memiliki laporan realisasi AO dengan pilihan tanggal closing, tanggal actual, jenis kelolaan, dan area/kantor. Screenshot yang diberikan memperlihatkan angka Baki Debet per AO.

Detail pemeriksaan kode dan batas implementasi lokal ada di [`API-COLLECTION-AUDIT.md`](API-COLLECTION-AUDIT.md). Implementasi lokal saat ini diperlakukan sebagai bukti kondisi awal, bukan kontrak API final.

## 3. Masalah dan tujuan

Saat ini halaman SC belum memiliki kontrak sumber data yang disepakati untuk menampilkan daftar debitur sesuai mapping pegawai yang login dan membandingkan posisi closing dengan actual.

Tujuan API:

1. Mengembalikan debitur yang termasuk cohort SC pada tanggal closing yang diminta.
2. Menyediakan nilai nominal closing, nominal actual, serta selisihnya untuk setiap rekening pada basis yang dipilih.
3. Menyediakan rekap jumlah rekening dan total nominal dalam cakupan hasil.
4. Membatasi hasil AO dan atasan berdasarkan identitas serta mapping akses di sisi server.
5. Menjadi sumber baca yang dapat dipakai Visitin tanpa mengirim kredensial aplikasi sensitif ke browser.

## 4. Pengguna dan cakupan akses

| Pengguna | Kebutuhan akses |
|---|---|
| AO | Melihat debitur yang dipetakan ke dirinya. |
| Atasan | Melihat semua AO dalam cakupan organisasinya. Batas cabang, Korwil, atau Pusat mengikuti mapping/otorisasi resmi. |
| Admin/integrator yang berwenang | Membantu integrasi sesuai izin yang diberikan; akses seluruh kantor tidak diasumsikan otomatis. |

Identitas pegawai berasal dari autentikasi SSO. API menentukan mapping AO dan cakupan organisasi dari sumber resmi di server. Parameter dari client tidak boleh dipakai untuk mengganti identitas, role, atau memperluas cakupan data.

**Keputusan akses yang perlu dikonfirmasi:** frasa “atasan melihat semua AO” berarti semua AO di cabang/Korwil/Pusat masing-masing atau semua AO lintas kantor. Rekomendasi draft ini adalah mengikuti hierarki organisasi dan permission yang sudah berlaku.

## 5. Ruang lingkup MVP

### Termasuk

- Endpoint baca untuk daftar debitur SC.
- Filter cohort `hari_menunggak` 0–30 pada snapshot `closing_date`, termasuk nilai batas 0 dan 30.
- Perbandingan snapshot actual untuk rekening dalam cohort closing.
- Field identitas minimum untuk mengenali rekening: nomor rekening, nama debitur, kantor, dan AO.
- Nilai `saldo_bank` atau `baki_debet` closing dan actual, selisih nominal, DPD closing dan actual, serta status perbandingan bila definisinya sudah disetujui.
- Rekap total rekening, total nominal closing, total nominal actual, dan selisih total.
- Pencarian, filter kantor/AO dalam cakupan, dan pagination jika ukuran data memerlukannya.
- Respons terpisah untuk data kosong, snapshot tidak tersedia, tidak terautentikasi, dan tidak memiliki akses.

### Di luar ruang lingkup

- Pembuatan/perubahan aktivitas penagihan, target pipeline, janji bayar, atau catatan kunjungan.
- Pembukuan atau rekonsiliasi pembayaran.
- Data BE, FE, Hapus Buku, atau laporan realisasi kredit lengkap.
- UI menu, dashboard, ekspor, dan perubahan sistem mapping pegawai.

## 6. Alur penggunaan

1. Backend Visitin meminta daftar SC dengan tanggal closing dan actual yang dipilih.
2. Bank API memvalidasi autentikasi dan mengidentifikasi pegawai.
3. Bank API mengambil mapping AO/cakupan organisasi pegawai dari sumber resmi.
4. API membentuk cohort dari snapshot closing berdasarkan DPD 0–30.
5. API mencocokkan rekening cohort dengan snapshot actual dan menghitung perubahan baki debet.
6. API mengembalikan rekap untuk seluruh hasil filter dan daftar untuk halaman yang diminta.

## 7. Kebutuhan data dan aturan bisnis

| ID | Prioritas | Kebutuhan |
|---|---|---|
| SC-API-01 | Must | Cohort ditentukan dari `hari_menunggak` pada closing, bukan dari DPD actual. |
| SC-API-02 | Must | Cohort mencakup DPD 0 sampai 30 secara inklusif. |
| SC-API-03 | Must | Setiap item membandingkan rekening yang sama pada snapshot actual. Rekening baru di luar cohort closing tidak ditambahkan ke daftar. |
| SC-API-04 | Must | Item berisi nilai closing, nilai actual, dan selisih `actual - closing` pada basis nominal yang dipilih. |
| SC-API-05 | Must | Ringkasan mengikuti filter dan cakupan akses yang sama dengan daftar, serta tidak berubah karena pagination. |
| SC-API-06 | Must | Nominal dikirim dalam format yang tidak kehilangan presisi untuk nilai besar. |
| SC-API-07 | Must | Pengguna hanya menerima rekening dalam mapping/cakupan server-side miliknya. |
| SC-API-08 | Should | Pencarian nomor rekening/nama dan filter kantor/AO tersedia selama tidak memperluas cakupan akses. |
| SC-API-09 | Should | Respons memuat DPD actual dan label cohort/pergerakan setelah definisinya disepakati. |
| SC-API-10 | Must | API menerima basis `baki_debet` atau `saldo_bank`, menggunakannya konsisten untuk nominal list/rekap, dan mengembalikan basis yang dipakai. |

### Data yang diusulkan pada item

- `no_rekening`
- `nama_nasabah`
- `kode_kantor`, `nama_kantor`
- `kode_ao`, `nama_ao` (dan identifier pegawai bila memang diperlukan client)
- `hari_menunggak_closing`, `nominal_closing`
- `hari_menunggak_actual`, `nominal_actual`
- `hitung_berdasarkan`, `selisih_nominal`
- `status_portofolio` (opsional sampai aturan status disetujui)

Daftar ini adalah usulan minimum untuk review. Alamat, nomor telepon, VA, transaksi mentah, dan data pribadi lain tidak termasuk kebutuhan daftar awal.

### Tanggal dan snapshot

- `closing_date` menunjuk tanggal snapshot akhir bulan.
- `actual_date` menunjuk snapshot harian yang dibandingkan dengan cohort.
- Format API yang diusulkan: `YYYY-MM-DD`; UI menampilkan tanggal sesuai locale Indonesia.
- Snapshot memakai tanggal kalender WIB; kontrak API tidak memerlukan jam untuk field tanggal.
- Rekomendasi default: Visitin mengirim kedua tanggal secara eksplisit agar hasil dapat direproduksi. Perilaku default API jika tanggal tidak dikirim harus disepakati.
- API menerima `hitung_berdasarkan=baki_debet|saldo_bank`; parameter ini memilih basis nominal, bukan sumber DPD untuk keanggotaan cohort.

### Rekap yang diusulkan

- `total_noa`
- `hitung_berdasarkan`
- `total_nominal_closing`
- `total_nominal_actual`
- `selisih_nominal`
- Jumlah rekening lunas/flow/pergerakan DPD, jika definisi status sudah tersedia.

## 8. Kontrak API awal untuk dibahas

Path kandidat, belum final:

```http
GET /api/v1/visitin/collection/sc/debiturs
```

Path ini diselaraskan dengan keluarga endpoint kandidat pada [`PRD-API-Collection-Kredit.md`](PRD-API-Collection-Kredit.md); seluruh path masih menunggu persetujuan pemilik Bank API.

Parameter kandidat:

| Parameter | Arti |
|---|---|
| `closing_date` | Tanggal snapshot cohort akhir bulan. |
| `actual_date` | Tanggal snapshot pembanding. |
| `hitung_berdasarkan` | Basis nominal `baki_debet` atau `saldo_bank`. |
| `kode_kantor` | Filter kantor yang berada dalam cakupan pegawai login. |
| `kode_ao` | Filter AO dalam cakupan pegawai login, terutama untuk tampilan atasan. |
| `search` | Pencarian nomor rekening atau nama debitur. |
| `page`, `limit` | Pagination daftar. |

Autentikasi diharapkan memakai mekanisme Bank API yang sudah berlaku: kredensial aplikasi dari backend Visitin dan identitas SSO pegawai. Detail header, response envelope, batas pagination, serta format error mengikuti kontrak resmi Bank API dan belum dikunci oleh PRD ini.

## 9. Kriteria penerimaan

- Jika tanggal closing dan actual dikirim, response mencerminkan snapshot tersebut; closing bukan tanggal akhir bulan ditolak atau ditangani sesuai validasi kontrak yang disepakati.
- Semua rekening dengan DPD closing 0 dan 30 diperlakukan konsisten sebagai anggota cohort.
- Rekening di luar DPD 0–30 saat closing tidak masuk daftar walaupun DPD actual berubah.
- AO tidak dapat melihat rekening AO lain dengan mengubah query parameter.
- Atasan dapat melihat semua AO dalam cakupan organisasi yang telah disetujui; kantor di luar cakupan tetap ditolak.
- Nilai baki debet closing, actual, selisih per item, dan rekap total dapat direkonsiliasi dari snapshot sumber.
- Rekap tetap mewakili seluruh hasil filter ketika daftar dibagi ke beberapa halaman.
- Jika snapshot actual tidak tersedia atau tidak lengkap, API tidak menyamarkan kegagalan snapshot sebagai saldo nol.
- Endpoint hanya membaca data dan tidak membuat aktivitas, target, atau perubahan rekening.

## 10. Dependensi dan risiko

- Snapshot `nominatif` tersedia untuk tanggal closing dan actual yang diminta.
- Mapping `ao_kredit` dan identitas SSO dapat menghubungkan rekening ke AO dan pegawai.
- Definisi cakupan atasan tersedia dari sistem otorisasi/struktur kantor.
- Bank API menyediakan autentikasi server-to-server dan identitas pegawai yang konsisten untuk aplikasi Visitin.
- Nomor rekening cukup stabil untuk pencocokan antar snapshot; perpindahan kantor atau perubahan mapping AO perlu aturan yang jelas.
- Snapshot tidak lengkap dapat membuat rekap actual tampak lebih rendah; status kelengkapan snapshot perlu diketahui API.

## 11. Keputusan terbuka untuk review

1. Apakah atasan cabang hanya melihat AO satu cabang, atasan Korwil melihat satu wilayah, dan Pusat melihat semua, atau ada hierarki berbeda?
2. Apakah akun dengan baki debet closing nol tetap masuk bila DPD-nya 0–30? Kode lokal sekarang membatasi baki debet positif, sedangkan instruksi produk hanya menyebut rentang DPD.
3. Jika rekening tidak ditemukan pada snapshot actual, apakah artinya lunas, pindah data, atau snapshot belum lengkap? Rekomendasi: bedakan keadaan tersebut sebelum memberi label `LUNAS`.
4. Pencocokan lintas snapshot memakai `no_rekening` saja atau pasangan `kode_kantor + no_rekening`? Bagaimana menangani rekening yang pindah kantor?
5. Mapping AO mengikuti mapping saat closing, mapping actual, atau mapping pegawai saat request?
6. Apakah status pergerakan perlu dirinci menjadi `LUNAS`, `FLOW >30`, DPD naik/turun, dan baki debet berubah, atau daftar plus angka sudah cukup?
7. Apakah filter AO diperlukan untuk atasan selain pencarian nama AO?
8. Jika tanggal tidak dikirim, apakah API menolak request atau otomatis memilih snapshot actual terbaru dan closing akhir bulan sebelumnya?
9. Basis default UI adalah `baki_debet` atau `saldo_bank`? Apakah basis hanya mengubah nominal rekap/tampilan atau juga menentukan rekening aktif/lunas?

## 12. Siap untuk implementasi ketika

- Cakupan role AO/atasan dan mapping source telah disetujui.
- Perlakuan baki debet nol dan rekening yang hilang dari actual sudah diputuskan.
- Pemilik endpoint, autentikasi, path, dan tanggal default disepakati oleh pemilik Bank API.
- Field item, rekap, pagination, dan error response disetujui oleh konsumen Visitin.

