# PRD — Penagihan Hapus Buku (PH)

**Status:** Draft untuk review  
**Versi:** 0.1  
**Fokus:** Pengelolaan penagihan portofolio Hapus Buku (PH)  
**Dokumen berikutnya:** `Desain.md`, setelah ruang lingkup PRD disepakati

## 1. Ringkasan

Produk ini membantu kantor pusat, Korwil, dan user cabang melihat serta menindaklanjuti data PH sesuai cakupan cabangnya. User cabang dapat mencatat dan memperbarui aktivitas penagihan. Pengalaman lapangan perlu nyaman dipakai lewat ponsel, sedangkan pengalaman kantor mendukung pemantauan portofolio.

Data PH berasal dari sumber/API yang ditetapkan bank. Aplikasi menjadi antarmuka untuk membaca data PH dan mengelola pekerjaan penagihan melalui API. Kepemilikan endpoint untuk aktivitas penagihan masih perlu disepakati.

## 2. Kondisi saat ini

Repo sudah memiliki halaman [`pages/hapus-buku.php`](../../pages/hapus-buku.php), tetapi isinya masih data simulasi: level `pusat` ditetapkan langsung di halaman, ringkasan saldo dan jumlah NOA statis, serta contoh debitur dan cabang. Halaman juga menyediakan pencarian/filter contoh dan tautan ke halaman kunjungan.

Fondasi aplikasi saat ini menggunakan PHP native dan memiliki API client bersama. Dokumen API repo yang ditemukan membahas autentikasi dan prospek; kontrak API PH belum ada di repo. Karena itu, tampilan dan data contoh PH saat ini belum menjadi sumber data operasional.

## 3. Masalah yang ingin diselesaikan

Data PH perlu terlihat oleh pihak yang tepat berdasarkan struktur cabang. Pusat memerlukan cakupan semua cabang, Korwil memerlukan cakupan cabang di bawah wilayahnya, dan user cabang memerlukan akses ke seluruh data PH cabangnya. Aktivitas penagihan juga perlu dicatat dan diperbarui supaya tindak lanjut dapat dipantau.

## 4. Tujuan

1. Menampilkan data PH sesuai akses cabang user.
2. Memungkinkan user cabang mencatat dan memperbarui aktivitas penagihan.
3. Menyediakan pengalaman yang mendukung pekerjaan lapangan dan pemantauan kantor.
4. Menggunakan API sebagai jalur baca dan simpan data operasional, bukan mengandalkan data dummy di halaman.

## 5. Pengguna dan cakupan akses

| Jenis pengguna | Cakupan data PH | Hak yang sudah disepakati |
|---|---|---|
| Pusat | Semua cabang | Melihat portofolio semua cabang |
| Korwil | Seluruh cabang di wilayahnya | Melihat PH dan riwayat kunjungan dalam cakupan wilayah |
| User cabang | Semua data PH di cabangnya | Melihat PH dan riwayat kunjungan dalam cakupan cabang; mencatat kunjungan mengikuti izin |

Pusat hanya melihat semua PH pada lingkup organisasinya; Korwil hanya melihat PH pada kantor di wilayahnya; user cabang hanya melihat PH pada kantornya. Cakupan ditentukan dari sesi dan struktur kantor, lalu ditegakkan di query server untuk daftar maupun ringkasan. Mengubah aktivitas oleh Pusat dan Korwil masih menunggu keputusan. Filter di tampilan tidak menjadi pembatas akses.

## 6. Ruang lingkup MVP

### Termasuk

- Daftar dan detail debitur/rekening PH yang disediakan sumber data resmi.
- Pembatasan data menurut cabang dan hierarki akses pada tabel di atas.
- Rekap, detail hasil, dan riwayat kunjungan mengikuti cakupan baca Pusat/Korwil/cabang yang sama.
- Pencarian dan filter pada data yang tersedia di API. Filter rinci menunggu kesepakatan field PH.
- Pencatatan aktivitas penagihan oleh user cabang, termasuk kemampuan memperbarui aktivitas sesuai aturan yang akan ditetapkan.
- Riwayat aktivitas pada detail PH agar tindak lanjut dapat dibaca kembali.
- Ringkasan pekerjaan kantor dan tampilan lapangan yang nyaman dipakai di ponsel.
- Kondisi loading, data kosong, gagal memuat, dan berhasil menyimpan.

### Di luar ruang lingkup saat ini

- Portofolio NPL dan pembagian remedial FE/BE berdasarkan DPD.
- Pengelolaan ulang data sumber PH atau perubahan data inti debitur di dalam aplikasi collection.
- Rekonsiliasi atau posting pembayaran ke sistem keuangan. Kebutuhan ini menunggu keputusan sumber data dan proses bisnis pembayaran.
- Pemisahan menjadi aplikasi kantor dan aplikasi lapangan yang berbeda. Arah sementara adalah satu produk dengan tampilan/tugas yang menyesuaikan konteks pengguna.

## 7. Alur utama

1. User masuk ke aplikasi dan identitas, peran, cabang, serta wilayahnya tersedia.
2. User membuka daftar PH. API mengembalikan hanya data dalam cakupan akses user.
3. User mencari atau memfilter data yang boleh diakses, lalu membuka detail PH.
4. User yang memiliki izin mencatat kunjungan pada PH dalam cakupannya.
5. Aktivitas tersimpan melalui API dan muncul pada riwayat debitur/rekening PH.
6. Pusat dan Korwil memantau data sesuai cakupannya.

## 8. Kebutuhan fungsional

| ID | Prioritas | Kebutuhan |
|---|---|---|
| PH-FR-01 | Must | Aplikasi mengambil daftar dan detail PH melalui API; data demo tidak tampil sebagai data operasional. |
| PH-FR-02 | Must | Pusat dapat melihat data seluruh cabang. |
| PH-FR-03 | Must | Korwil hanya dapat melihat cabang yang berada di bawah wilayahnya. |
| PH-FR-04 | Must | User cabang dapat melihat semua data PH yang terkait dengan cabangnya. |
| PH-FR-05 | Must | User cabang dapat membuat dan memperbarui catatan aktivitas penagihan pada data PH cabangnya. |
| PH-FR-06 | Must | Detail PH menampilkan riwayat aktivitas yang sudah tersimpan. |
| PH-FR-07 | Must | API memvalidasi hak akses pada setiap permintaan baca dan tulis berdasarkan user dan cakupan cabang. |
| PH-FR-08 | Should | Daftar PH menyediakan pencarian dan filter yang didukung field dan endpoint API. |
| PH-FR-09 | Should | Tampilan lapangan dioptimalkan untuk ponsel; tampilan kantor mendukung pemantauan portofolio di layar lebih besar. |
| PH-FR-10 | Should | Daftar dan detail menampilkan kondisi memuat, kosong, gagal, serta berhasil dengan pesan yang jelas. |

## 9. Kriteria penerimaan

- User pusat dapat memuat data PH dari semua cabang.
- User Korwil hanya menerima data cabang di bawah wilayahnya; mencoba membaca cabang lain lewat URL atau request API ditolak.
- User cabang hanya menerima data PH cabangnya dan dapat membuat serta memperbarui aktivitas pada data tersebut.
- User tidak dapat membaca atau mengubah PH di luar cakupannya dengan mengganti parameter cabang atau ID pada request.
- Aktivitas yang berhasil disimpan muncul kembali pada riwayat setelah halaman dimuat ulang.
- Jika API gagal atau belum tersedia, halaman menunjukkan keadaan gagal/kosong dan tidak menyajikan data dummy seolah-olah nyata.
- Tampilan daftar dan aktivitas tetap dapat digunakan pada ukuran layar ponsel maupun desktop.

## 10. Batas integrasi dan rekomendasi teknis

- API bank menjadi sumber data utama untuk data inti PH, termasuk identitas rekening/debitur, cabang, dan nilai PH yang memang disediakan oleh sistem sumber.
- Aplikasi web menjadi client API; aplikasi tidak membaca database bank secara langsung.
- Data aktivitas collection perlu tersimpan secara persisten melalui API. Jika bank-api menyediakan endpoint untuk daftar/detail PH sekaligus aktivitas collection, aplikasi dapat berfungsi sebagai frontend client saja. Jika bank-api hanya menyediakan data inti PH, perlu ada API/service collection untuk menyimpan aktivitas.
- Kontrak API harus mencakup autentikasi, cakupan cabang, daftar/detail PH, pembuatan dan pembaruan aktivitas, riwayat aktivitas, pagination/filter, serta format error.
- Selama kontrak API disusun, UI boleh memakai fixture/mock yang jelas diberi label dan berada di balik lapisan service yang nantinya dapat diganti dengan client API.

## 11. Keputusan yang masih diperlukan

1. **Kepemilikan API:** Apakah bank-api menyediakan operasi baca PH dan CRUD aktivitas collection, atau aktivitas disimpan oleh service collection terpisah?
2. **Field PH:** Field resmi apa saja yang dikirim API, identifier unik apa yang dipakai, dan field mana yang bisa dicari atau difilter?
3. **Aktivitas collection:** Jenis aktivitas, hasil, field wajib, aturan mengedit/menghapus, dan kebutuhan lampiran/lokasi.
4. **Hak kantor:** Apakah user pusat dan Korwil hanya melihat aktivitas atau juga boleh membuat/memperbaruinya?
5. **Akses lapangan:** Apakah semua user cabang mencatat aktivitas, atau ada peran collector lapangan khusus?
6. **Penugasan:** Apakah data PH perlu dialokasikan ke petugas tertentu? Jika iya, siapa yang melakukan mapping dan seberapa sering?
7. **Ringkasan:** Angka apa yang perlu tampil di dashboard kantor, misalnya jumlah NOA dan total saldo PH, serta apakah nilai tersebut tersedia dari API?
8. **Pembayaran:** Apakah aplikasi hanya mencatat hasil follow-up/janji bayar, atau juga perlu menampilkan pembayaran aktual dari sistem lain?

## 12. Siap menuju Desain.md ketika

- Pemilik API dan batas data yang dikelola tiap sistem sudah disepakati.
- Hak akses serta hak edit untuk pusat, Korwil, dan cabang sudah jelas.
- Field utama PH dan kebutuhan pencarian/filter sudah diketahui.
- Alur pencatatan aktivitas collection sudah disetujui.

Setelah keputusan tersebut jelas, `Desain.md` dapat merinci alur kantor/lapangan, struktur halaman, komponen UI, state halaman, dan kontrak data yang diperlukan.
