# Integrasi API Amount Call dan Pembayaran Terakhir untuk Hapus Buku PH

Status: endpoint `/amount-call-ph/` sudah tersedia dan terhubung dari backend PHP Visitin. Request bulk mengirim daftar kantor dalam cakupan akun beserta tanggal Closing dan Actual; data dicache lokal sebelum digabung ke daftar PH.

## Tujuan

Visitin perlu menampilkan total Amount Call dan pembayaran terakhir per rekening PH pada daftar Hapus Buku. Local PH snapshot tetap menjadi sumber daftar rekening. Visitin meminta data Amount Call secara bulk berdasarkan kantor dan rentang tanggal, lalu menggabungkannya dengan PH secara lokal di PHP.

## Endpoint yang diminta

```http
POST https://devsso.bkkjateng.co.id/amount-call-ph/
Content-Type: application/json
```

Visitin akan memanggil endpoint ini dari server PHP, bukan dari browser React. Mekanisme autentikasi mengikuti kontrak devsso yang disediakan untuk aplikasi server-side.

## Request body yang diusulkan

```json
{
  "closing_date": "2026-11-30",
  "actual_date": "2026-12-13",
  "kode_kantor": [
    "001",
    "002",
    "003",
    "004",
    "005",
    "006",
    "007"
  ]
}
```

- `closing_date`: tanggal snapshot PH yang dipilih di Visitin, format `YYYY-MM-DD`.
- `actual_date`: tanggal batas akhir harian yang dipilih di Visitin, format `YYYY-MM-DD`.
- `kode_kantor`: daftar kode kantor yang diminta. Untuk filter Korwil, PHP mengembangkan pilihan itu menjadi semua kode kantor pada Korwil tersebut. Untuk "semua kantor", PHP mengirim seluruh kode kantor dalam cakupan akses pengguna; untuk kantor tertentu, hanya satu kode. Tidak ada field Korwil di tabel Amount Call, jadi Korwil diterjemahkan menjadi daftar `kode_kantor` sebelum request.
- Contoh request di atas untuk Korwil Semarang Raya. Filter Korwil lain mengirim semua kode kantor dari helper Korwil yang dipilih; filter "Semua kantor" mengirim gabungan seluruh kode yang diizinkan untuk pengguna tersebut.
- Daftar kode berasal dari helper pemetaan kantor Visitin: `001`-`007` Semarang Raya, `008`-`014` Solo Raya, `015`-`021` Banyumas Raya, dan `022`-`028` Pekalongan Raya. Jika mapping berubah, helper tersebut yang diperbarui.
- Filter waktu: jumlahkan transaksi dengan tanggal transaksi **lebih besar dari** `closing_date` dan **kurang dari atau sama dengan** `actual_date`.
- Berdasarkan struktur tabel Amount Call yang diberikan, filter memakai `tanggal_transaksi`; nominal agregat yang diusulkan memakai kolom `total`.
- API mengagregasi di sisi Monbis menjadi maksimal satu item per pasangan kantor dan rekening untuk kode kantor yang diminta; nomor rekening tidak perlu dikirim satu per satu dan respons tidak perlu memuat baris transaksi mentah.

## Response body yang diusulkan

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
      },
      {
        "no_rekening": "002000001265",
        "kode_kantor": "003",
        "amount_call": "0.00",
        "last_payment": null
      }
    ]
  }
}
```

- Setiap item menyertakan `kode_kantor` dan `no_rekening` sebagai string. Join lokal Visitin memakai keduanya: `PH.kode_kantor = AmountCall.kode_kantor` dan `PH.nomor_rekening = AmountCall.no_rekening`. Nomor rekening tidak diubah menjadi angka supaya nol di depan tetap ada.
- `amount_call` adalah `SUM(total)` per kantor dan rekening pada rentang tersebut, dikembalikan sebagai string desimal.
- `last_payment` adalah pembayaran terbaru dalam rentang tersebut. `tanggal_transaksi` memakai format `YYYY-MM-DD`, sedangkan `total` adalah nominal transaksi pada tanggal terbaru. Jika ada beberapa baris untuk rekening yang sama pada tanggal terbaru, usulan awalnya jumlahkan `total` pada tanggal itu.
- Jika bulk response hanya mengirim rekening dengan transaksi, rekening PH yang tidak ditemukan saat join diisi Visitin dengan `amount_call: "0.00"` dan `last_payment: null`.
- Response berisi ringkasan per rekening, bukan transaksi mentah, agar ukuran payload lebih kecil.

## Penggabungan dan pengurangan request berulang

PHP Visitin menggabungkan hasil bulk ke daftar PH dengan join kiri berdasarkan `kode_kantor` dan rekening. Dengan begitu rekening PH yang tidak memiliki pembayaran dalam rentang tetap tampil.

PHP memanggil endpoint sekali untuk kombinasi `kode_kantor` + `closing_date` + `actual_date`, lalu menyimpan hasilnya pada cache lokal dengan masa berlaku yang dapat dikonfigurasi. Pencarian, pagination, dan pergantian halaman memakai data cache yang sama; perubahan kantor atau tanggal membentuk kunci cache baru. Masa cache dan cara penyegarannya perlu disepakati agar data harian tetap cukup mutakhir.

## Bentuk respons yang dipakai Visitin

- Setiap `items[]` memakai `kode_kantor`, `no_rekening`, `amount_call`, dan `last_payment` sesuai contoh respons di atas.
- Nilai `last_payment` dipetakan ke tanggal dan nominal pada respons Visitin. Jika tidak ada pembayaran di rentang, Visitin menyimpan nilai kosong dan menampilkan Amount Call nol.
- Filter `Sudah bayar` memakai `amount_call > 0`; `Belum bayar` memakai `amount_call <= 0`. Filter bekerja di backend sebelum pagination.
- Tabel cache ada di database lokal Visitin dan diperbarui setiap 300 detik secara default. Nilai TTL dapat diubah melalui `COLLECTION_PH_AMOUNT_CALL_CACHE_TTL_SECONDS`.
- Cache mencakup seluruh kantor yang tersedia untuk scope akun dan rentang tanggal, sehingga pencarian, pagination, dan perubahan kantor di dalam scope tidak memanggil endpoint berulang kali.

Daftar `kode_kantor` selalu dihitung PHP sesuai scope pengguna; filter browser tidak dapat memperluas cakupan. Kredensial aplikasi tetap berada di server dan tidak dikirim ke React/browser. Rekening tanpa transaksi tetap tampil dari snapshot PH dengan Amount Call nol dan pembayaran terakhir kosong.
