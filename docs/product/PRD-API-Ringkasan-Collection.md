# PRD API Ringkasan Collection Visitin

**Status:** Draft untuk review Bank API / Monbis  
**Versi:** 0.1  
**Tanggal:** 14 Desember 2026  
**Pemilik API yang diusulkan:** Bank API / Monbis  
**Konsumen:** Backend Visitin  
**Dokumen terkait:** [`PRD-API-Collection-Kredit.md`](PRD-API-Collection-Kredit.md), [`PRD-API-Collection-SC.md`](PRD-API-Collection-SC.md), [`PRD-UI-Penagihan.md`](PRD-UI-Penagihan.md)

## 1. Ringkasan

Visitin membutuhkan ringkasan portofolio Collection Kredit yang cepat untuk halaman Ringkasan. Data kredit saat ini dimuat lewat endpoint daftar rekening BE, FE, dan SC. Setiap respons membawa item rekening, padahal kartu ringkasan hanya perlu agregat. Selain menambah ukuran respons, penjumlahan hasil FE dan BE dapat menghitung rekening yang sama dua kali karena BE merupakan bagian dari FE.

PRD ini meminta endpoint baca khusus yang mengembalikan agregat sesuai scope pegawai tanpa mengirim daftar rekening. Total rekening harus mengikuti cohort unik `ALL` yang sudah didefinisikan pada kontrak Bank API. Visitin tetap mengambil saldo PH dan jumlah kunjungan dari API internal Visitin karena data tersebut disimpan di Visitin.

## 2. Kondisi saat ini

- Kontrak Bank API branch `develop` menyediakan `GET /api/v1/visitin/collection/{segment}/debiturs` untuk `ALL`, `SC`, `FE`, dan `BE`.
- Respons daftar berisi `summary` untuk seluruh hasil filter. Pagination hanya membagi `items`.
- Frontend Ringkasan memanggil daftar untuk setiap lini yang boleh dilihat pegawai, dengan maksimal 25 item per lini. Permintaan berjalan paralel.
- Ringkasan jumlah rekening saat ini menjumlahkan jumlah setiap lini. Karena FE mencakup BE, total gabungan FE dan BE dapat terhitung ganda.
- Kartu saldo PH dan hitungan kunjungan menggunakan data yang dilayani backend Visitin. Agenda tindak lanjut juga menggabungkan data rekening dengan aktivitas kunjungan Visitin.
- Kontrak `ALL` mendefinisikan cohort unik: SC dari snapshot closing dan FE/BE dari snapshot actual; label item ditentukan dari DPD actual.

## 3. Masalah dan tujuan

### Masalah

1. Kartu ringkasan menerima respons daftar rekening yang lebih besar dari kebutuhan tampilannya.
2. Total rekening lintas lini harus unik dan tidak boleh berasal dari penjumlahan FE + BE yang overlap.
3. Data portofolio Monbis bercampur dalam satu layar dengan PH dan aktivitas yang sumbernya adalah Visitin.

### Tujuan

- Menyediakan satu respons agregat untuk Ringkasan Collection Kredit.
- Mengembalikan total rekening unik dan nominal pada basis `baki_debet`.
- Menyediakan rekap per lini yang mengikuti label eksklusif pada cohort `ALL`.
- Menerapkan scope pegawai di server Bank API.
- Mengurangi transfer item rekening untuk kebutuhan kartu ringkasan.

### Bukan tujuan

- Mengubah atau menyimpan rekening, pembayaran, mapping pegawai, maupun aktivitas kunjungan.
- Menggantikan endpoint daftar/detail rekening yang dipakai halaman antrean dan detail.
- Memindahkan data PH atau kunjungan Visitin ke Bank API.
- Mengirim seluruh data rekening ke browser untuk menghitung agregat di frontend.

## 4. Pengguna dan hak akses

| Peran | Ringkasan yang diizinkan |
|---|---|
| AO Kredit | Rekening SC sesuai `id_peg` dan kantor dalam profil pegawai. |
| AO Remedial | Rekening FE/BE sesuai mapping dan scope kantor pegawai. |
| Korwil | Kantor dalam wilayah Korwil sesuai profil SSO. |
| Pusat | Kantor 001-028 sesuai profil dan otorisasi. |
| Jabatan/cabang lain | Cabang pada profil pegawai. |

Bank API menentukan scope dari profil SIMPEG/SSO di server. Parameter Visitin seperti `kode_kantor`, `kode_ao`, dan lini hanya boleh mempersempit scope. Parameter request tidak boleh memperluas akses. Detail aturan scope mengikuti kontrak Collection Kredit yang berlaku.

## 5. Pemilik dan sumber data

| Data | Sumber otoritatif | Termasuk endpoint Monbis ini |
|---|---|---:|
| Jumlah rekening kredit unik dan baki debet closing/actual | Snapshot DPK melalui Bank API | Ya |
| Breakdown rekening SC/FE/BE | Snapshot DPK melalui Bank API | Ya |
| Jumlah rekening Hapus Buku dan Saldo PH | Backend Visitin dan sumber Amount Call yang dipakai Visitin | Tidak |
| Jumlah kunjungan periode ini | Tabel aktivitas Visitin | Tidak |
| Agenda rekening yang perlu ditindaklanjuti | Gabungan data rekening dan aktivitas Visitin | Tidak |

Jika kelak dibutuhkan satu respons untuk seluruh kartu halaman, Visitin dapat menambahkan endpoint agregator internal. Endpoint Monbis dalam PRD ini hanya menjadi sumber agregat portofolio kredit.

## 6. Kontrak endpoint

### Endpoint yang diminta

```http
GET /api/v1/visitin/collection/{segment}/summary
```

`segment` menerima `ALL`, `SC`, `FE`, atau `BE`. Request hanya memakai query parameter dan tidak memakai request body.

### Autentikasi

Semua request dilakukan backend Visitin ke Bank API dengan header:

```http
App: <kode aplikasi>
X-App-Token: <token aplikasi>
Authorization: Bearer <JWT pegawai>
Accept: application/json
```

`App`, `X-App-Token`, dan JWT pegawai disimpan/dikelola server-side. Kredensial aplikasi tidak boleh diteruskan ke browser.

### Query parameter

| Parameter | Wajib | Aturan |
|---|---:|---|
| `closing_date` | Ya | Format `YYYY-MM-DD`, tanggal akhir bulan. |
| `actual_date` | Ya | Format `YYYY-MM-DD`, tidak boleh sebelum `closing_date`. |
| `hitung_berdasarkan` | Ya | V1 menggunakan `baki_debet`. Nilai `saldo_bank` tidak dipakai oleh Ringkasan Visitin. |
| `kode_kantor` | Tidak | Mempersempit kantor dalam scope pegawai. Kantor di luar scope ditolak. |
| `kode_ao` | Tidak | Mempersempit AO dalam scope pegawai. AO Kredit SC/ALL hanya boleh meminta `id_peg` sendiri. |
| `status_pembayaran` | Tidak | `semua` sebagai default, atau enum yang tersedia pada kontrak daftar. Filter diterapkan ke summary dan breakdown secara konsisten. |

Pencarian teks, pagination, dan `limit` tidak diperlukan pada endpoint summary-only. Jika endpoint khusus belum tersedia, Visitin dapat menggunakan endpoint daftar yang sudah ada dengan `page=1&limit=1`; summary tetap harus menghitung seluruh hasil filter, bukan satu item halaman.

### Semantik cohort dan nominal

- `ALL` mengikuti definisi pada kontrak Bank API: cohort unik SC berdasarkan closing dan FE/BE berdasarkan actual.
- Identitas unik rekening adalah pasangan `kode_kantor` + `no_rekening`; jangan menggabungkan hanya berdasarkan nomor rekening.
- Total `ALL` tidak boleh dihitung dengan menjumlahkan count FE dan BE mentah karena FE mencakup rekening BE.
- Breakdown `by_segment` pada respons `ALL` menggunakan label eksklusif dari klasifikasi `ALL`; jumlah breakdown harus sama dengan `summary.total_noa`.
- `total_nominal_closing` dan `total_nominal_actual` memakai basis yang diminta dan kumpulan rekening unik yang sama. `selisih_nominal` adalah actual dikurangi closing.
- Nominal dikirim sebagai string desimal agar presisi tidak hilang.
- Nilai atau snapshot yang tidak tersedia tetap `null` dan dilaporkan melalui jumlah missing. Nilai yang tidak tersedia tidak boleh dianggap saldo nol.
- Summary mengikuti seluruh filter request dan scope server, terlepas dari cara halaman menampilkan kartu.

## 7. Bentuk respons

Respons sukses menggunakan envelope Bank API yang sudah berlaku. Endpoint summary tidak mengirim `items` atau data identitas rekening.

```json
{
  "status": 200,
  "message": "Ringkasan Collection berhasil dimuat.",
  "data": {
    "segment": "ALL",
    "closing_date": "2026-11-30",
    "actual_date": "2026-12-13",
    "hitung_berdasarkan": "baki_debet",
    "scope": {
      "type": "korwil",
      "office_codes": ["001", "002"],
      "group_code": null,
      "region_name": "Semarang Raya"
    },
    "summary": {
      "total_noa": 123,
      "total_nominal_closing": "123456789.00",
      "total_nominal_actual": "120456789.00",
      "selisih_nominal": "-3000000.00",
      "total_transaksi_kredit": "4500000.00",
      "total_kewajiban_angsuran_pokok": "6000000.00",
      "total_kewajiban_angsuran_bunga": "2500000.00",
      "snapshot_missing_count": 0,
      "by_segment": {
        "SC": {
          "total_noa": 80,
          "total_nominal_closing": "50000000.00",
          "total_nominal_actual": "49000000.00",
          "selisih_nominal": "-1000000.00"
        },
        "FE": {
          "total_noa": 30,
          "total_nominal_closing": "40000000.00",
          "total_nominal_actual": "39000000.00",
          "selisih_nominal": "-1000000.00"
        },
        "BE": {
          "total_noa": 13,
          "total_nominal_closing": "33456789.00",
          "total_nominal_actual": "32456789.00",
          "selisih_nominal": "-1000000.00"
        }
      }
    }
  }
}
```

**Catatan contoh:** angka di atas sintetis untuk menunjukkan tipe dan hubungan field; bukan data produksi. Nama field `snapshot_missing_count` dapat disesuaikan dengan katalog missing count resmi Bank API. Jika field missing dihitung terpisah per snapshot atau nominal, gunakan nama terpisah dan dokumentasikan definisinya.

### Field minimum

| Field | Tipe | Arti |
|---|---|---|
| `segment` | string | Segment yang diringkas. |
| `closing_date`, `actual_date` | string tanggal | Snapshot yang dipakai. |
| `hitung_berdasarkan` | string | Basis nominal, V1 `baki_debet`. |
| `scope` | object | Scope otorisasi yang diterapkan server. |
| `summary.total_noa` | integer | Jumlah rekening unik sesuai segment/scope/filter. |
| `summary.total_nominal_closing` | string decimal atau `null` | Jumlah baki debet closing. |
| `summary.total_nominal_actual` | string decimal atau `null` | Jumlah baki debet actual. |
| `summary.selisih_nominal` | string decimal atau `null` | Actual dikurangi closing. |
| `summary.*_missing_count` | integer | Jumlah nilai/snapshot yang tidak tersedia. |
| `summary.by_segment` | object, khusus `ALL` | Breakdown eksklusif SC/FE/BE yang totalnya sama dengan `total_noa`. |

Field transaksi dan kewajiban dapat dikirim mengikuti summary list yang sudah tersedia. Visitin V1 tidak memerlukannya untuk kartu mobile; field tersebut tidak boleh memperlambat endpoint summary.

## 8. Error response

Gunakan format envelope dan arti status yang konsisten dengan Bank API Collection.

| HTTP | Kondisi |
|---:|---|
| 400 | Tanggal, basis, segment, atau filter tidak valid. |
| 401 | Header aplikasi atau Bearer JWT tidak ada/tidak valid. |
| 403 | Pegawai tidak berhak melihat scope/filter yang diminta. |
| 404 | Snapshot closing/actual yang diperlukan tidak tersedia. |
| 503 | Database DPK atau Bank API tidak tersedia. |

Jika snapshot tersedia sebagian, API sebaiknya mengembalikan respons sukses dengan nilai terdampak `null` dan missing count, bukan mengubah nilai yang hilang menjadi nol.

## 9. Kebutuhan performa dan keamanan

- Endpoint hanya membaca data dan tidak memiliki efek samping.
- Query harus menghasilkan agregat langsung dari snapshot yang diperlukan; jangan memuat semua rekening lalu menjumlahkannya di aplikasi.
- Respons summary tidak menyertakan baris rekening, nama debitur, alamat, VA, atau field detail lain.
- Terapkan scope sebelum agregasi supaya angka tidak bocor lintas kantor/AO.
- Cache internal boleh digunakan bila key memasukkan scope yang sudah diverifikasi, tanggal, segment, basis, dan filter. Jangan memakai cache bersama lintas scope pegawai.
- Jangan cache kredensial atau JWT. Kebijakan TTL dan invalidasi mengikuti jadwal pembaruan snapshot dan harus dikonfirmasi pemilik API.
- Catat latency dan error rate endpoint. Target latency final ditetapkan setelah pengukuran baseline endpoint daftar saat ini.

## 10. Perubahan yang diperlukan di Visitin

1. Backend Visitin memanggil endpoint summary Monbis dengan kredensial server-side dan JWT pegawai.
2. Frontend hanya memanggil backend Visitin; browser tidak memanggil Monbis langsung.
3. Kartu Collection Kredit memakai `summary.total_noa` dari segment `ALL` agar jumlahnya unik.
4. Kartu Saldo PH tetap memakai summary Hapus Buku dari backend Visitin.
5. Kartu Kunjungan periode ini tetap memakai agregat aktivitas PH/kredit dari backend Visitin.
6. Agenda tindak lanjut tetap memakai data item dan riwayat yang diperlukan. Endpoint summary-only tidak menggantikan endpoint daftar untuk agenda.
7. Jika Monbis belum menyediakan endpoint baru, Visitin dapat mencoba endpoint daftar `ALL` yang sudah ada dengan `limit=1`. Gunakan cara ini hanya bila latency dan bentuk summary memenuhi kebutuhan.

## 11. Kriteria penerimaan

- Request `ALL` untuk pegawai yang berhak mengembalikan jumlah rekening unik sesuai cohort kontrak.
- Jumlah `by_segment.SC + by_segment.FE + by_segment.BE` sama dengan `summary.total_noa` pada respons `ALL`.
- Nilai FE/BE tidak terhitung dua kali pada total unik.
- Filter kantor/AO tidak pernah memperluas scope pegawai.
- Nominal respons tetap string decimal dan `selisih_nominal = total_nominal_actual - total_nominal_closing` pada presisi sumber.
- Missing snapshot/nilai dilaporkan sebagai missing dan tidak diubah menjadi nol.
- Endpoint summary tidak mengirim array rekening atau data identitas debitur.
- Data untuk scope pegawai yang berbeda tidak saling terbaca melalui request atau cache.
- Visitin dapat memakai summary kredit tanpa mengubah sumber saldo PH dan aktivitas kunjungan.
- Latency diukur dan dibandingkan dengan baseline endpoint daftar sebelum endpoint dirilis ke production.

## 12. Dependensi dan keputusan terbuka

| Topik | Keputusan yang diminta |
|---|---|
| Ketersediaan | Apakah endpoint daftar `ALL` dari branch develop sudah tersedia di production dan dapat dipakai dengan `limit=1`? |
| Implementasi | Apakah Monbis memilih endpoint summary-only yang diusulkan atau mengoptimalkan endpoint daftar `ALL`? |
| Breakdown | Konfirmasi bahwa `by_segment` pada `ALL` bersifat eksklusif sesuai label ALL, bukan count mentah FE yang mencakup BE. |
| Missing count | Konfirmasi nama dan definisi field `summary.*_missing_count`. |
| Scope | Konfirmasi bahwa scope summary sama persis dengan scope endpoint daftar Collection. |
| Performa | Tetapkan target latency setelah baseline request saat ini diukur. |
| Data PH/kunjungan | Tetap dilayani backend Visitin; perubahan kepemilikan data memerlukan PRD terpisah. |

## 13. Rencana rollout

1. Pemilik Bank API mengonfirmasi ketersediaan `ALL`, definisi summary, scope, dan baseline performa.
2. Implementasikan atau aktifkan endpoint summary di branch develop.
3. Visitin backend mengintegrasikan endpoint melalui proxy server-side.
4. Bandingkan hasil summary baru dengan summary seluruh daftar pada filter dan scope yang sama, termasuk kasus overlap FE/BE.
5. Aktifkan pemakaian summary endpoint di halaman Ringkasan setelah nilai dan scope cocok.
6. Pantau error dan latency setelah deployment production.

