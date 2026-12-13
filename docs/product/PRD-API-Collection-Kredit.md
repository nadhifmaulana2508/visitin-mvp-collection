# PRD — API Collection Kredit

**Status:** Draft untuk review  
**Versi:** 0.1  
**Cakupan:** Detail debitur serta daftar BE, FE, dan SC  
**Pemilik implementasi yang diusulkan:** Bank API  
**Dokumen terkait:** [`PRD-API-Collection-SC.md`](PRD-API-Collection-SC.md), [`PRD-UI-Penagihan.md`](PRD-UI-Penagihan.md), [`API-COLLECTION-AUDIT.md`](API-COLLECTION-AUDIT.md)

## 1. Ringkasan

Visitin membutuhkan satu kontrak API baca untuk empat kebutuhan Collection Kredit:

1. detail satu debitur;
2. daftar debitur BE;
3. daftar debitur FE;
4. daftar debitur SC.

Monbis `search_debitur` dan `migrasi_bucket` menjadi referensi perilaku data, snapshot, filter, dan pergerakan bucket. Nilai nominal yang dipakai untuk rekap/list dapat dipilih antara `saldo_bank` dan `baki_debet`. Keduanya tetap menjadi sumber angka dari snapshot; pilihan basis tidak mengubah arti DPD.

Dokumen ini merancang kebutuhan dan kontrak kandidat. Tidak ada implementasi API atau perubahan UI dalam cakupan PRD.

## 2. Temuan dari halaman Monbis

Temuan berikut berasal dari halaman dan kode Monbis yang diperiksa. Perilaku tersebut menjadi referensi; pemilik Bank API masih perlu mengonfirmasi sumber dan aturan final.

### Search Debitur

- Pencarian memakai pasangan tanggal `closing_date` dan `harian_date`.
- Parameter yang terlihat meliputi kantor, Kankas, AO, kolektibilitas, minggu tanggal jatuh tempo, kecamatan/kelurahan, status jatuh tempo, batas tunggakan, pencarian nama/rekening, dan pagination.
- Pengguna dapat memilih `hitung_berdasarkan=baki_debet` atau `saldo_bank`. Default halaman saat ini `baki_debet`.
- Hasil menampilkan identitas rekening, debitur, kantor/Kankas/AO, produk/kolektibilitas, tanggal jatuh tempo, DPD/HMP/HMB, nominal, tunggakan, kewajiban angsuran, pembayaran, dan status.
- Modal Search Debitur juga memuat aksi pipeline dan komitmen. Aksi tulis tersebut tidak termasuk endpoint baca yang dirancang di PRD ini.

### Migrasi Bucket

- Request memasangkan `closing_date` dengan `harian_date`, serta menerima `nominal_field`, area/kantor, dan flag proyeksi.
- Matriks melihat perpindahan bucket closing ke actual. Visual bucket Monbis: `0`, `1-7`, `8-14`, `15-21`, `22-30`, `FE` (31–180), dan `BE` (>180). Keadaan tanpa saldo/akun pada actual ditampilkan sebagai `O`/lunas; rekening yang muncul di actual tanpa pasangan closing dapat menjadi realisasi baru.
- Detail drilldown mempertahankan bucket asal/tujuan, data rekening, nominal closing/actual, DPD, pembayaran dalam periode, dan status pergerakan.
- Halaman migrasi saat ini default ke `saldo_bank`, berbeda dari default Search Debitur.

### Mapping AO

- Referensi Monbis untuk remedial menyediakan mapping terpisah `ao_fe_id_peg` dan `ao_be_id_peg` per rekening.
- PRD SC sebelumnya menetapkan pemetaan SC melalui AO Kredit dan membatasi data AO login pada rekening yang dipetakan kepadanya. Aturan SC tersebut dipakai kembali di sini.
- Sumber mapping, snapshot efektif mapping, dan hierarki atasan untuk kontrak Bank API tetap perlu disetujui pemilik sistem.

## 3. Masalah dan tujuan

Halaman Collection memerlukan data rekening yang konsisten untuk tiga lini dengan batas DPD dan mapping berbeda. Tanpa kontrak bersama, tiap halaman berisiko memakai tanggal, basis nominal, detail, dan aturan akses yang berbeda.

Tujuan:

- menyediakan daftar dan detail berdasarkan snapshot DPK yang sama;
- menampilkan perbandingan closing dan actual serta pergerakan bucket;
- menjaga mapping SC berbeda dari mapping remedial BE/FE;
- mendukung pilihan nominal `saldo_bank` atau `baki_debet` secara konsisten;
- memberi rekap untuk hasil terfilter tanpa memuat seluruh rekening ke browser;
- menjaga identitas debitur dan cakupan data di bawah otorisasi server.

## 4. Pengguna dan akses

| Pengguna | BE / FE | SC |
|---|---|---|
| AO Remedial | Rekening yang ditugaskan ke pegawai pada mapping BE atau FE. | Tidak berlaku kecuali juga memiliki akses SC. |
| AO Kredit | Tidak berlaku kecuali memiliki mapping remedial. | Rekening mapping AO Kredit miliknya, mengikuti PRD SC. |
| Atasan | Seluruh AO remedial dalam cakupan kantor/wilayah yang diizinkan. | Seluruh AO Kredit dalam cakupan organisasi sesuai PRD SC. |
| Admin yang diotorisasi | Cakupan sesuai permission eksplisit. | Cakupan sesuai permission eksplisit. |

API mengidentifikasi pegawai dari autentikasi SSO dan menerapkan scope dari sisi server. `kode_kantor`, `ao_id_peg`, atau parameter filter lain hanya boleh mempersempit hasil yang diizinkan. Filter dari client tidak menjadi bukti hak akses.

Untuk SC, gunakan aturan mapping dan pertanyaan terbuka pada [`PRD-API-Collection-SC.md`](PRD-API-Collection-SC.md). Untuk BE/FE, kandidat mapping adalah assignment remedial per rekening: kolom AO FE untuk FE dan AO BE untuk BE.

## 5. Ruang lingkup MVP

### Termasuk

- API detail debitur berdasarkan pasangan kantor dan nomor rekening.
- API daftar untuk masing-masing lini BE, FE, dan SC.
- Filter tanggal closing dan actual.
- Pilihan basis nominal `saldo_bank` atau `baki_debet`.
- Field bucket/DPD closing dan actual, status pergerakan, dan selisih nominal.
- Rekap jumlah rekening serta jumlah nominal pada basis yang dipilih.
- Pencarian, filter AO/kantor dalam scope, dan pagination.
- Data kosong, snapshot tidak tersedia, error autentikasi, dan error akses yang berbeda.
- Pembatasan field sensitif sesuai permission, termasuk saldo tabungan/VA bila kelak dibutuhkan.

### Di luar ruang lingkup

- Menyimpan atau mengubah aktivitas, komitmen, pipeline, dan mapping AO.
- Pembukuan pembayaran atau perubahan nominatif.
- Ekspor massal dan seluruh fitur pencarian/filter lanjutan Search Debitur.
- Endpoint rekap matriks migrasi bucket tersendiri. PRD ini hanya memakai semantik bucket/migrasi untuk item list/detail.
- Data proyeksi; MVP membaca snapshot actual. Kebutuhan `is_proyeksi` perlu keputusan terpisah.
- Tampilan React/PHP Visitin.

## 6. Kontrak endpoint kandidat

Path masih usulan untuk dibahas dengan pemilik Bank API.

| Kebutuhan | Method dan path kandidat | Isi |
|---|---|---|
| Detail debitur | `GET /api/v1/visitin/collection/debiturs/{kode_kantor}/{no_rekening}` | Profil ringkas, snapshot closing/actual, bucket, tunggakan, dan pembayaran sesuai permission. |
| List BE | `GET /api/v1/visitin/collection/be/debiturs` | Daftar rekening BE sesuai tanggal, nominal, mapping, dan scope. |
| List FE | `GET /api/v1/visitin/collection/fe/debiturs` | Daftar rekening FE sesuai tanggal, nominal, mapping, dan scope. |
| List SC | `GET /api/v1/visitin/collection/sc/debiturs` | Cohort SC sesuai aturan di PRD SC, ditambah nominal basis yang dipilih. |

Alternatif desain: satu route list dengan parameter `segment=BE|FE|SC`. Pemilik API dapat memilih satu route umum atau tiga path khusus selama kontrak data, izin, dan batas segment tetap sama.

### Parameter kandidat untuk list

| Parameter | Keterangan |
|---|---|
| `closing_date` | Snapshot closing pembanding. Untuk snapshot bulanan, tanggalnya akhir bulan. |
| `actual_date` | Snapshot actual harian. Di halaman Monbis parameter ini disebut `harian_date`. |
| `hitung_berdasarkan` | Enum `baki_debet` atau `saldo_bank`; direkomendasikan eksplisit pada setiap request. |
| `kode_kantor` | Mempersempit kantor dalam scope pengguna. |
| `ao_id_peg` | Filter AO dalam scope pengguna, terutama untuk atasan. |
| `search` | Nomor rekening atau nama debitur. |
| `page`, `limit` | Pagination daftar. |

Nama parameter baru diseragamkan ke `hitung_berdasarkan`. Integrasi lama Monbis memakai `nominal_field` pada Migrasi Bucket dan `hitung_berdasarkan` pada Search Debitur; alias kompatibilitas dapat diputuskan pemilik Bank API.

### Contoh response list

```http
GET /api/v1/visitin/collection/fe/debiturs?closing_date=2026-11-30&actual_date=2026-12-13&hitung_berdasarkan=baki_debet&page=1&limit=20
```

```json
{
  "status": 200,
  "message": "OK",
  "data": {
    "segment": "FE",
    "closing_date": "2026-11-30",
    "actual_date": "2026-12-13",
    "hitung_berdasarkan": "baki_debet",
    "scope": {"type": "ao_remedial", "office_codes": ["001"]},
    "summary": {
      "total_noa": 1,
      "total_nominal_closing": "12000000.00",
      "total_nominal_actual": "11500000.00",
      "selisih_nominal": "-500000.00"
    },
    "items": [
      {
        "kode_kantor": "001",
        "no_rekening": "001000000001",
        "nama_nasabah": "Contoh Debitur",
        "kode_ao": "EMP001",
        "nama_ao": "Contoh AO Remedial",
        "hari_menunggak_closing": 28,
        "bucket_closing": "22-30",
        "nominal_closing": "12000000.00",
        "hari_menunggak_actual": 36,
        "bucket_actual": "FE",
        "nominal_actual": "11500000.00",
        "selisih_nominal": "-500000.00",
        "movement_status": "FLOW"
      }
    ],
    "pagination": {"page": 1, "limit": 20, "total": 1, "total_pages": 1}
  }
}
```

Nama bucket, cakupan mapping, dan status di contoh bersifat ilustrasi sampai keputusan produk dikunci.

### Contoh response detail

```http
GET /api/v1/visitin/collection/debiturs/001/001000000001?closing_date=2026-11-30&actual_date=2026-12-13&hitung_berdasarkan=saldo_bank
```

```json
{
  "status": 200,
  "message": "OK",
  "data": {
    "kode_kantor": "001",
    "no_rekening": "001000000001",
    "nama_nasabah": "Contoh Debitur",
    "hitung_berdasarkan": "saldo_bank",
    "closing": {
      "tanggal": "2026-11-30",
      "hari_menunggak": 28,
      "bucket": "22-30",
      "nominal": "13000000.00"
    },
    "actual": {
      "tanggal": "2026-12-13",
      "hari_menunggak": 36,
      "bucket": "FE",
      "nominal": "12800000.00"
    },
    "selisih_nominal": "-200000.00",
    "movement_status": "FLOW"
  }
}
```

## 7. Definisi segment dan nominal — usulan awal

### Segment

| Endpoint | Kriteria cohort yang diusulkan | Mapping penanggung jawab |
|---|---|---|
| SC | `hari_menunggak` 0–30 pada `closing_date`, inklusif. Detail mapping ada di PRD SC sebelumnya. | `ao_kredit` berdasarkan pegawai AO login; atasan mengikuti scope organisasi yang disetujui. |
| FE | `hari_menunggak` >30 pada `actual_date`; tampilkan bucket aktual eksklusif FE (31–180) atau BE (>180). | `ao_fe_id_peg` / assignment FE. |
| BE | `hari_menunggak` >180 pada `actual_date`. | `ao_be_id_peg` / assignment BE. |

**Keputusan:** BE berarti `hari_menunggak >180`. DPD tepat 180 tetap masuk bucket FE.

FE pada PRD UI Visitin berarti seluruh rekening di atas 30 hari dan mencakup rekening prioritas BE. Label bucket Migrasi Bucket berbeda: FE hanya 31–180 dan BE di atas 180. Usulan ini mempertahankan kedua arti dengan memisahkan **segment kerja FE** (DPD >30, termasuk BE) dari **label bucket** (FE 31–180 atau BE >180).

Kriteria tanggal FE/BE di atas masih perlu disetujui. Data mapping remedial Monbis yang diperiksa membentuk daftar mapping dari `closing_date`, sedangkan kebutuhan antrean kerja dapat menghendaki status DPD pada `actual_date`.

### Basis nominal

- Nilai yang tersedia untuk dipilih: `baki_debet` dan `saldo_bank`.
- `hitung_berdasarkan` memilih basis nominal untuk kolom utama, rekap, selisih nominal, dan pengurutan nominal; response mengembalikan basis yang dipakai.
- Klasifikasi DPD/bucket tetap dihitung dari `hari_menunggak`, bukan dari nominal terpilih.
- Nominal dikirim sebagai string desimal agar presisi nilai besar terjaga.
- Default belum dikunci. Monbis Search Debitur default `baki_debet`, Migrasi Bucket default `saldo_bank`; Visitin perlu mengirim basis eksplisit agar tidak bergantung default yang berbeda.

## 8. Bentuk data kandidat

### Item list

- Identitas: `kode_kantor`, `no_rekening`, `nama_nasabah`, `nama_kantor`, `kode_ao`, `nama_ao`.
- Posisi closing: `hari_menunggak_closing`, `bucket_closing`, `nominal_closing`.
- Posisi actual: `hari_menunggak_actual`, `bucket_actual`, `nominal_actual`.
- Perbandingan: `selisih_nominal`, `movement_status` (`LUNAS`, `REALISASI`, `BTC/BACKFLOW`, `STAY`, `PERBAIKAN`, `PEMBURUKAN`, atau `FLOW`) setelah definisi final.
- Metadata response: `closing_date`, `actual_date`, `hitung_berdasarkan`, `scope`, `summary`, `pagination`.

### Detail debitur

Detail kandidat mengikuti field berguna di Search Debitur, tetapi dibagi menurut sensitivitas:

- **Posisi kredit:** produk, kolektibilitas, DPD/HMP/HMB, nominal basis, baki debet, tunggakan pokok/bunga, plafond, nilai CKPN, tanggal realisasi dan jatuh tempo.
- **Kantor/penanggung jawab:** kantor, Kankas, AO Kredit atau AO Remedial aktif, dan mapping FE/BE jika dibutuhkan pengguna berizin.
- **Perbandingan:** bucket closing/actual, DPD closing/actual, perubahan nominal, pembayaran pokok/bunga/denda pada periode `(closing_date, actual_date]`, dan tanggal bayar terakhir.
- **Field sensitif:** alamat, nomor HP, saldo tabungan, VA, dan detail rekening tabungan tidak dikirim kecuali kontrak serta permission menyatakan perlu.

Detail menggunakan `kode_kantor + no_rekening` sebagai identitas request kandidat. Perilaku jika rekening pindah kantor selama periode perlu disepakati. Semua nominal basis pilihan dapat dikirim sebagai `nominal_closing` dan `nominal_actual`; API boleh menambahkan nilai `saldo_bank_*` dan `baki_debet_*` terpisah jika konsumen memang membutuhkan keduanya.

## 9. Tanggal, pergerakan, dan status data

- Format tanggal request/response: `YYYY-MM-DD`, berdasarkan tanggal snapshot WIB. Field tanggal tidak berisi jam.
- `closing_date` dan `actual_date` diproses sebagai pasangan. Visitin direkomendasikan mengirim keduanya secara eksplisit.
- Periode pembayaran mengikuti pola Monbis: setelah akhir hari closing sampai dengan akhir hari actual, yaitu `tgl_trans > closing_date` dan `tgl_trans <= actual_date`.
- Migrasi Bucket membandingkan bucket closing ke actual. Status kandidat membedakan rekening aktif, lunas/tidak aktif, realisasi baru, backflow/BTC, tetap, membaik, memburuk, dan flow.
- Rekening yang hilang dari snapshot actual tidak boleh langsung dianggap lunas tanpa mengetahui kelengkapan snapshot dan aturan penutupan rekening.
- Jika snapshot aktual tidak tersedia, endpoint mengembalikan status data tidak tersedia; API tidak mengisi nominal nol seolah-olah saldo sudah tervalidasi.

## 10. Kebutuhan fungsional dan penerimaan

| ID | Prioritas | Kebutuhan / kriteria penerimaan |
|---|---|---|
| COL-API-01 | Must | Detail mengembalikan rekening yang cocok dengan kantor dan nomor rekening; data di luar scope tidak terungkap. |
| COL-API-02 | Must | List BE, FE, dan SC memakai aturan segment yang telah disetujui serta mengembalikan mapping AO yang tepat. |
| COL-API-03 | Must | AO remedial hanya menerima rekening yang dialokasikan untuk FE/BE kepada pegawai itu. |
| COL-API-04 | Must | AO Kredit hanya menerima rekening mapping dirinya untuk SC sesuai PRD SC. |
| COL-API-05 | Must | Atasan melihat seluruh AO dalam scope organisasi; mengganti parameter kantor/AO tidak dapat melewati batas tersebut. |
| COL-API-06 | Must | Nilai `hitung_berdasarkan` membatasi nominal yang dijumlahkan ke `baki_debet` atau `saldo_bank`, dan basis pilihan tercantum pada response. |
| COL-API-07 | Must | Rekap mengikuti filter/scope seluruh hasil dan tidak berubah karena pagination. |
| COL-API-08 | Must | Data closing, actual, pembayaran periode, dan bucket dapat ditelusuri ke tanggal snapshot yang dikirim. |
| COL-API-09 | Must | Field sensitif hanya muncul jika diizinkan permission khusus. |
| COL-API-10 | Must | Endpoint untuk kebutuhan ini bersifat baca; aktivitas/pipeline/komitmen tidak ditulis oleh endpoint list/detail. |
| COL-API-11 | Should | Pencarian dan filter kantor/AO dapat digunakan tanpa memperluas scope. |
| COL-API-12 | Should | Ringkasan menampilkan NOA serta total nominal closing, actual, dan selisih. |

## 11. Dependensi

- Snapshot `nominatif` closing dan actual tersedia dan status kelengkapannya diketahui.
- Data `saldo_bank`, `baki_debet`, tunggakan, DPD, kolektibilitas, pembayaran, dan master kantor tersedia pada sumber resmi.
- Mapping `ao_kredit` tersedia untuk SC.
- Mapping remedial FE/BE dan identitas pegawainya dapat diakses Bank API.
- SSO dapat memberikan identitas pegawai; data role, kantor, Korwil, serta permission atasan memiliki sumber otoritatif.
- API server-to-server dapat dipanggil backend Visitin tanpa membocorkan token aplikasi ke browser.

## 12. Keputusan terbuka untuk review

1. Apakah tiga path list khusus lebih disukai, atau satu list endpoint dengan `segment=BE|FE|SC`?
2. Untuk FE/BE, membership list mengikuti DPD pada `closing_date` atau `actual_date`? Usulan antrean kerja memakai actual; SC tetap memakai closing sesuai PRD sebelumnya.
3. Apakah FE list mencakup semua DPD >30 termasuk BE, sementara label bucket tetap FE 31–180/BE >180? Ini sejalan dengan PRD UI Visitin, tetapi berbeda dari pembagian eksklusif pada matrix Monbis.
4. Mapping BE/FE yang dipakai Bank API berasal dari tabel `mapping_ao_remedial` yang sama atau sumber lain? Apakah mapping mengikuti tanggal closing atau mapping aktif saat request?
5. `saldo_bank` atau `baki_debet` mana yang menjadi default UI? Apakah basis yang dipilih hanya mengubah rekap/kolom nominal, atau juga menentukan status nol/lunas dan keanggotaan list?
6. Jika rekening tidak muncul pada actual, apakah statusnya lunas, pindah kantor, atau snapshot tidak lengkap?
7. Pencocokan lintas tanggal menggunakan `no_rekening` saja atau `kode_kantor + no_rekening`? Bagaimana rekening yang pindah kantor ditangani?
8. Apakah detail memerlukan alamat, HP, tabungan, VA, pembayaran mentah, dan data tabungan? Permission apa yang wajib untuk setiap kelompok field?
9. Apakah list/detail memerlukan filter lanjutan Search Debitur (Kankas, kolek, minggu jatuh tempo, kecamatan/kelurahan, status bayar, batas tunggakan) pada MVP?
10. Apakah data proyeksi `is_proyeksi` dibutuhkan atau cukup snapshot actual?
11. Apa default tanggal jika caller tidak mengirim `closing_date` atau `actual_date`?

## 13. Siap untuk implementasi ketika

- Definisi FE/BE/SC dan tanggal acuan tiap segment disetujui.
- Mapping AO/remedial dan cakupan atasan diketahui oleh pemilik Bank API.
- Perilaku saldo nol, rekening hilang di actual, dan rekening pindah kantor ditentukan.
- Basis nominal, default, filter MVP, field detail sensitif, serta status pergerakan disetujui.
- Path endpoint, autentikasi, pagination, envelope response, dan error code dikunci bersama konsumen Visitin.

