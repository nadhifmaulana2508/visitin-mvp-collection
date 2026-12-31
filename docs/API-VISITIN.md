# API Visitin

Ringkasan endpoint yang ditandai **Visitin** pada kontrak API BKK. Nilai nominal berupa string desimal agar presisi tetap terjaga. Endpoint memakai JSON kecuali dinyatakan lain.

## Autentikasi

Endpoint `/amount-call-ph/` dan `/rekap-ph/` memakai header aplikasi:

```http
App: visitin
X-App-Token: <token-aplikasi-aktif>
```

Endpoint `/api/v1/visitin/...` memakai header aplikasi dan JWT pegawai:

```http
App: visitin
X-App-Token: <token-aplikasi-aktif>
Authorization: Bearer <JWT>
Accept: application/json
```

Respons JSON umumnya berbentuk `{"status": <HTTP>, "message": "...", "data": ...}`. `meta` dapat ikut dikirim sebagai field tambahan. Respons error juga menggunakan envelope ini dengan `data: null`.

## Daftar endpoint

| Method | Endpoint | Kegunaan |
|---|---|---|
| POST | `/amount-call-ph/` | Jumlah PH dan pembayaran terakhir per kantor/rekening |
| POST | `/rekap-ph/` | Rekap pokok, bunga, total PH per kantor |
| GET | `/api/v1/visitin/check-realisasi-kredit` | Cari realisasi kredit baru dan top up |
| GET | `/api/v1/visitin/collection/{segment}/summary` | Rekap agregat Collection |
| GET | `/api/v1/visitin/collection/{segment}/debiturs` | Daftar debitur Collection beserta rekap dan pagination |
| GET | `/api/v1/visitin/collection/{segment}/debiturs/{kode_kantor}/{no_rekening}` | Detail Collection satu rekening |
| GET | `/api/v1/visitin/pipeline/rekomendasi` | Rekap agregat rekomendasi pipeline kredit |

---

## 1. Amount Call PH

```http
POST /amount-call-ph/
Content-Type: application/json
```

Body wajib:

```json
{
  "closing_date": "2026-11-30",
  "actual_date": "2026-12-13",
  "kode_kantor": ["001", "002"]
}
```

Tanggal berformat `YYYY-MM-DD`; `closing_date` tidak boleh setelah `actual_date`. `kode_kantor` berisi 1–100 string unik. Batas transaksi adalah `tanggal_transaksi > closing_date` dan `<= actual_date`. Caller harus lebih dulu membatasi kantor sesuai hak pengguna.

Sukses `200` mengembalikan maksimal satu item per pasangan kantor/rekening. Rekening tanpa transaksi tidak dimasukkan. Caller dapat mengisi sendiri rekening yang tidak ditemukan dengan nominal `0.00` dan `last_payment: null`.

```json
{
  "status": 200,
  "message": "OK",
  "data": {
    "closing_date": "2026-11-30",
    "actual_date": "2026-12-13",
    "items": [
      {
        "no_rekening": "002000001379",
        "kode_kantor": "002",
        "amount_call": "125000.00",
        "last_payment": {
          "tanggal_transaksi": "2026-12-12",
          "total": "50000.00"
        }
      }
    ]
  }
}
```

`amount_call` adalah jumlah `total` pada rentang tanggal; `last_payment` menjumlah transaksi pada tanggal terbaru.

## 2. Rekap PH

```http
POST /rekap-ph/
Content-Type: application/json
```

Body dan validasi tanggal/kantor sama dengan Amount Call PH. Contoh body:

```json
{
  "closing_date": "2026-11-30",
  "actual_date": "2026-12-13",
  "kode_kantor": ["001", "002"]
}
```

Sukses `200` selalu mengembalikan setiap kode kantor yang diminta. Kantor tanpa transaksi mendapat nominal nol.

```json
{
  "status": 200,
  "message": "OK",
  "data": {
    "closing_date": "2026-11-30",
    "actual_date": "2026-12-13",
    "items": [
      {
        "kode_kantor": "001",
        "cabang": "Contoh Kantor",
        "pokok": "100000.00",
        "bunga": "25000.00",
        "total": "125000.00"
      }
    ]
  }
}
```

`cabang` dapat `null` jika kode kantor tidak ditemukan pada master.

## 3. Check realisasi kredit

```http
GET /api/v1/visitin/check-realisasi-kredit?nama_nasabah=ADHI&page=1&limit=20
```

Query:

| Nama | Wajib | Ketentuan |
|---|---|---|
| `no_rekening` | Salah satu dari dua filter | Pencarian tepat, maksimal 50 karakter |
| `nama_nasabah` | Salah satu dari dua filter | Pencarian sebagian, 2–100 karakter |
| `page` | Tidak | Integer minimal 1, default 1 |
| `limit` | Tidak | Integer 1–100, default 20 |

Jika kedua filter dikirim, hasil harus cocok dengan keduanya. Data meliputi transaksi `110` (realisasi baru) dan `080` (top up), dalam dua bulan terakhir menurut `tgl_trans`. Scope kantor diambil dari profil SSO; profil kantor `000` dapat mencari semua kantor. Profil lain dibatasi ke kantor sendiri.

Respons sukses `200`:

```json
{
  "status": 200,
  "message": "Data realisasi kredit berhasil dimuat.",
  "data": {
    "scope": {"kode_kantor": "013", "all_kantor": false},
    "period": {"start_date": "2026-10-21", "end_date": "2026-12-21", "filter_date": "tgl_trans"},
    "search": {"no_rekening": null, "nama_nasabah": "ADHI"},
    "items": [
      {
        "kode_kantor": "013", "no_rekening": "013120000373",
        "nama_nasabah": "ADHITYA SURADI", "alamat": "TAPURAN",
        "realisasi_pokok": "150000000.00", "tanggal_realisasi": "2026-10-16",
        "jml_angsuran": 60, "suku_bunga_per_tahun": "12.0",
        "kode_produk": "120", "nama_produk": "Kredit Mikro BKK", "kode_promo": null,
        "kode_group1": "013000", "kode_group2": "013016",
        "tgl_trans": "2026-10-16 00:00:00", "kode_trans": "110",
        "nama_ao": "CONTOH AO", "id_peg": "135-095"
      }
    ],
    "pagination": {"page": 1, "limit": 20, "total": 1, "total_pages": 1}
  }
}
```

Field nama/ID AO atau produk bernilai `null` jika lookup tidak menemukan data.

## 4. Collection

`segment` menerima `ALL`, `BE`, `FE`, atau `SC`. `BE` adalah DPD actual >180; `FE` DPD actual >30 (termasuk BE); `SC` cohort DPD closing 0–30. Untuk hasil `ALL`, kategori pada hasil adalah eksklusif.

### Query umum

`closing_date` dan `actual_date` wajib dalam format tanggal. `hitung_berdasarkan` menerima `baki_debet` atau `saldo_bank` untuk daftar/detail, tetapi endpoint summary hanya menerima `baki_debet`. Filter opsional:

| Nama | Nilai/arti |
|---|---|
| `kode_kantor` | Kode kantor dalam scope profil |
| `kode_ao` | Filter AO dalam scope; aturan AO Kredit SC mengikat pada ID pegawai login |
| `status_pembayaran` | `semua` (default), `sudah_bayar`, `belum_bayar` |
| `search` | Hanya daftar; cari rekening, nama debitur, kantor, atau AO (maks 100 karakter) |
| `page`, `limit` | Hanya daftar; default 1 dan 20, limit maksimum 100 |

Status pembayaran dihitung pada rentang `(closing_date, actual_date]`; angsuran pokok, bunga, atau denda positif berarti sudah bayar.

### 4a. Ringkasan

```http
GET /api/v1/visitin/collection/ALL/summary?closing_date=2026-11-30&actual_date=2026-12-13&hitung_berdasarkan=baki_debet
```

Sukses `200` mengandung `segment`, tanggal, `hitung_berdasarkan`, `scope`, dan `summary`. Tidak ada array item rekening. Untuk `ALL`, `summary.by_segment` mengandung rekap SC/FE/BE.

```json
{
  "status": 200,
  "message": "Ringkasan Collection berhasil dimuat.",
  "data": {
    "segment": "ALL", "closing_date": "2026-11-30", "actual_date": "2026-12-13",
    "hitung_berdasarkan": "baki_debet",
    "scope": {"type": "korwil", "office_codes": ["001", "002"], "group_code": null, "region_name": "Semarang Raya"},
    "summary": {
      "total_noa": 123, "total_nominal_closing": "123456789.00",
      "total_nominal_actual": "120456789.00", "selisih_nominal": "-3000000.00",
      "snapshot_missing_count": 0, "lunas_count": 4,
      "by_segment": {
        "SC": {"total_noa": 80, "total_nominal_closing": "50000000.00", "total_nominal_actual": "49000000.00", "selisih_nominal": "-1000000.00"},
        "FE": {"total_noa": 30, "total_nominal_closing": "40000000.00", "total_nominal_actual": "39000000.00", "selisih_nominal": "-1000000.00"},
        "BE": {"total_noa": 13, "total_nominal_closing": "33456789.00", "total_nominal_actual": "32456789.00", "selisih_nominal": "-1000000.00"}
      }
    }
  }
}
```

Selain field contoh di atas, `summary` dapat memuat `total_transaksi_kredit`, kewajiban angsuran pokok/bunga, jumlah snapshot closing/actual/kewajiban yang hilang, nilai nominal yang tidak tersedia, serta `lunas_count`. Pada response daftar, `by_segment` juga merupakan breakdown agregat.

### 4b. Daftar debitur

```http
GET /api/v1/visitin/collection/SC/debiturs?closing_date=2026-11-30&actual_date=2026-12-13&hitung_berdasarkan=baki_debet&page=1&limit=20
```

Respons `200` berisi properti ringkasan yang sama seperti summary, ditambah `items` dan `pagination`. Properti setiap item:

`segment`, `kode_kantor`, `nama_kantor`, `no_rekening`, `nama_nasabah`, `kode_ao`, `nama_ao`, `job_position_ao`, `kode_group2`, `wajib_cleansing`, `keterangan_cleansing`, `hari_menunggak_closing`, `nominal_closing`, `hari_menunggak_actual`, `nominal_actual`, `kode_group1`, `nama_kankas`, `tgl_jatuh_tempo`, `va_mandiri`, `va_permata`, `kolektibilitas`, `nilai_ckpn`, `tunggakan_pokok`, `tunggakan_bunga`, `hari_menunggak_pokok`, `hari_menunggak_bunga`, `alamat`, `kewajiban_angsuran_pokok`, `kewajiban_angsuran_bunga`, `status_pembayaran`, `angsuran_pokok_periode`, `angsuran_bunga_periode`, `angsuran_denda_periode`, `diskon_bunga_periode`, `total_transaksi_kredit`, `hitung_berdasarkan`, `selisih_nominal`, `status_portofolio`.

Kolom nilai/nominal yang sumbernya tidak tersedia dapat `null`. `status_pembayaran` adalah `SUDAH_BAYAR` atau `BELUM_BAYAR`; `status_portofolio` dapat `LUNAS`, `ACTUAL_VALUE_UNAVAILABLE`, `CLOSING_VALUE_UNAVAILABLE`, `REALISASI`, atau `null`. Pagination: `{page, limit, total, total_pages}`.

### 4c. Detail satu debitur

```http
GET /api/v1/visitin/collection/SC/debiturs/001/001000001234?closing_date=2026-11-30&actual_date=2026-12-13&hitung_berdasarkan=baki_debet
```

Path mewajibkan `kode_kantor` tiga digit dan `no_rekening` maksimal 50 karakter. Respons `200` berisi `segment`, tanggal, `kewajiban_snapshot_date`, `hitung_berdasarkan`, `filter_status_pembayaran`, dan satu objek `item`. `item` berisi field debitur/nominal dan pembayaran yang sama seperti item pada daftar (tanpa field yang sudah menjadi parameter jalur seperti nomor rekening/kantor). Tidak ditemukan dalam scope menghasilkan `404`.

### Respons error Collection

| HTTP | Kondisi |
|---:|---|
| 400 | Tanggal, basis nominal, filter/search, pagination, atau path tidak valid; summary juga menolak `search`, `page`, dan `limit` |
| 401 | Header aplikasi atau Bearer JWT tidak ada/tidak valid |
| 403 | Aplikasi/profil tidak berhak, profil kantor tidak ada, atau filter/path di luar scope |
| 404 | Snapshot closing/actual tidak tersedia; detail juga 404 bila rekening dalam scope tidak ditemukan |
| 503 | Database DPK atau Bank API tidak tersedia |

## 5. Rekomendasi pipeline

```http
GET /api/v1/visitin/pipeline/rekomendasi?closing_date=2025-12-31&actual_date=2026-12-21&breakdown_by=CABANG
```

| Query | Wajib | Nilai/arti |
|---|---|---|
| `closing_date` | Ya | Tanggal snapshot, wajib 31 Desember |
| `actual_date` | Tidak | Snapshot pembanding; default hari ini WIB |
| `kode_kantor` | Tidak | Kantor dalam scope; `000` berarti semua kantor hanya untuk Pusat |
| `breakdown_by` | Tidak | `CABANG`, `KANKAS`, atau `AO`; default CABANG untuk multi-kantor dan KANKAS untuk satu kantor |
| `kolektibilitas` | Tidak | `L`, `DP`, atau `L,DP`; default `L,DP` |

Respons hanya agregat, tanpa rekening/debitur. `data` memuat `period` (tahun jatuh tempo, closing/actual, batas periode target), `filters`, `scope`, `summary`, `items`, dan `total`. Ringkasan dan setiap item memuat metrik berikut: `noa_target`, `plafon_closing`, `noa_sudah`, `nominal_sudah`, `persentase_sudah`, `noa_lunas`, `nominal_lunas`, `noa_belum_lunas`, `sisa_belum_lunas`, `plafon_belum_lunas`, `noa_topup`, `os_topup`, `noa_retensi`, `os_retensi`, `noa_drop`, `os_drop`. Setiap item juga memuat `kode_cabang`, `nama_kantor`, `group_code`, dan `group_label`.

```json
{
  "status": 200,
  "message": "Data rekomendasi pipeline berhasil dimuat.",
  "data": {
    "period": {"tahun_jt": 2026, "closing_date": "2025-12-31", "actual_date": "2026-12-21", "target_start_date": "2026-01-01", "target_end_date_exclusive": "2027-01-01"},
    "filters": {"breakdown_by": "CABANG", "kolektibilitas": ["L", "DP"], "kode_kantor": "001"},
    "scope": {"type": "branch", "office_codes": ["001"], "region_name": null},
    "summary": {"noa_target": 59, "plafon_closing": "34029500000.00", "noa_sudah": 0, "nominal_sudah": "0.00", "persentase_sudah": "0.00", "noa_lunas": 59, "nominal_lunas": "34029500000.00", "noa_belum_lunas": 0, "sisa_belum_lunas": "0.00", "plafon_belum_lunas": "0.00", "noa_topup": 0, "os_topup": "0.00", "noa_retensi": 0, "os_retensi": "0.00", "noa_drop": 0, "os_drop": "0.00"},
    "items": [{"kode_cabang": "001", "nama_kantor": "Contoh Kantor", "group_code": "001", "group_label": "Contoh Kantor", "noa_target": 59, "plafon_closing": "34029500000.00", "noa_sudah": 0, "nominal_sudah": "0.00", "noa_lunas": 59, "nominal_lunas": "34029500000.00", "noa_belum_lunas": 0, "sisa_belum_lunas": "0.00", "plafon_belum_lunas": "0.00", "noa_topup": 0, "os_topup": "0.00", "noa_retensi": 0, "os_retensi": "0.00", "noa_drop": 0, "os_drop": "0.00"}],
    "total": 1
  }
}
```

Scope kantor berasal dari profil SSO: cabang hanya kantornya, Korwil wilayahnya, dan Pusat dapat memilih kantor `001`–`028`. `closing_date` menentukan cohort closing, sedangkan `actual_date` menjadi tanggal pembanding.

## Semua status respons

| HTTP | Amount Call / Rekap PH | Check realisasi | Collection | Pipeline |
|---:|---|---|---|---|
| 200 | Berhasil; payload sesuai bentuk di atas | Berhasil; `data` berisi scope, periode, search, items, pagination | Berhasil; bentuk bergantung summary/daftar/detail | Berhasil; data agregat |
| 400 | JSON/tanggal/urutan tanggal/daftar kantor tidak valid | Filter pencarian atau pagination tidak valid; filter pencarian wajib | Tanggal, basis, filter, search, pagination, atau path tidak valid | Tanggal/kantor/breakdown/kolektibilitas tidak valid |
| 401 | `App` atau `X-App-Token` tidak dikirim | Header aplikasi atau Bearer JWT tidak ada | Header aplikasi atau Bearer JWT tidak ada | Header aplikasi atau Bearer JWT tidak ada |
| 403 | Aplikasi tidak terdaftar/nonaktif atau token salah | Cabang aktif tidak tersedia atau rekening di luar scope | Token/profil/filter tidak memiliki scope | Profil/filter di luar scope |
| 404 | — | — | Snapshot tidak ada; atau rekening detail tidak ditemukan | Snapshot closing/actual tidak tersedia |
| 413 | Body melewati batas ukuran request | — | — | — |
| 503 | Database DPK tidak tersedia | Database DPK tidak tersedia | Database DPK atau Bank API tidak tersedia | Database DPK tidak tersedia |

Error dikirim sebagai JSON envelope umum, misalnya:

```json
{"status": 400, "message": "Parameter tidak valid.", "data": null}
```

Pesan persis mengikuti kondisi validasi/runtime pada endpoint; lihat `message` aktual dari response.
