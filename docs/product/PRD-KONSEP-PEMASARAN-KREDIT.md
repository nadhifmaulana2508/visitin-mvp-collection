# Rancangan Konsep Pemasaran Kredit Visitin

**Status:** Rancangan konsep untuk ditinjau  
**Sumber:** Usulan Divisi Pemasaran dan keputusan rancangan dalam diskusi  
**Catatan:** Angka SLA dan jendela atribusi di bawah masih usulan, belum menjadi kebijakan resmi.

## 1. Tujuan

Visitin mendukung pencatatan prospek kredit, penugasan dan tindak lanjut AO, pemantauan pipeline, serta evaluasi aktivitas dan hasil pemasaran kredit. Rancangan ini menerjemahkan usulan Divisi Pemasaran menjadi batas kerja aplikasi. Keputusan bisnis yang memerlukan kebijakan internal tetap perlu disahkan oleh pemilik proses.

## 2. Struktur halaman

Menu utama Kredit terdiri dari lima halaman:

1. **Ringkasan** — ringkasan prospek, pipeline, keterlambatan, aktivitas pemasaran, hasil pencairan, dan kinerja AO. Matriks kuadran menjadi bagian halaman ini, bukan menu tersendiri.
2. **Prospek** — daftar dan input prospek yang masih berada sebelum pipeline, termasuk status menunggu penugasan, Kesepakatan Pengajuan, Collect Data, SLIK, dan RAC.
3. **Penugasan AO** — antrean untuk pejabat penugasan; data prospeknya sama dengan halaman Prospek.
4. **Pipeline Kredit** — daftar prospek yang lolos pemeriksaan wajib, dikelompokkan dari tahap Survey sampai Closing.
5. **Agenda AO** — daftar tindak lanjut yang perlu dilakukan.

**Detail Prospek** adalah halaman detail yang dibuka dari Prospek atau Pipeline, bukan menu utama. Detail memuat riwayat tahap, aktivitas, pemeriksaan, dokumen, keputusan, pengalihan AO, dan pencairan terkait.

### Form Tambah Prospek Reguler

Form ditujukan kepada semua karyawan yang berizin dan tidak meminta input Existing. Field wajib: nama calon debitur, nomor HP/WhatsApp, cabang tujuan, dan kebutuhan/alasan referal singkat. Field opsional: usaha/pekerjaan, lokasi singkat, dan perkiraan kebutuhan kredit. Penginput dan waktu input diambil otomatis dari sesi. Detail pemeriksaan kredit tidak diminta pada form awal.

## 3. Entitas dan siklus prospek

Prospek dan Pipeline adalah **satu entitas dengan fase berbeda**, bukan dua catatan atau tabel bisnis yang terpisah. Satu prospek memiliki satu ID sepanjang siklusnya. Menu Prospek dan Pipeline menampilkan fase kerja berbeda dari kumpulan prospek yang sama.

Setiap kebutuhan/pengajuan kredit menjadi satu prospek. Pengajuan ulang atau kebutuhan kredit baru dibuat sebagai prospek baru yang ditautkan ke prospek sebelumnya. Riwayat lama tetap tersimpan. Jalur input prospek reguler dan jalur prospek existing dari Kabid Pemasaran dibedakan sejak awal.

Setiap perubahan tahap perlu menyimpan waktu masuk/keluar, pemilik tahap, aktor perubahan, dan alasan bila tertahan, dikembalikan, atau dialihkan.

## 4. Alur dan kriteria tahap

1. **Pencatatan Prospek Reguler** — form Tambah Prospek hanya mencatat prospek reguler dari karyawan. Prospek reguler masuk antrean penugasan. Prospek existing menggunakan alur terpisah yang dimulai oleh Kabid Pemasaran; prospek existing tidak dipilih atau dibuat dari form Tambah Prospek reguler.
2. **Penugasan AO** — prospek reguler ditetapkan kepada AO oleh pejabat berwenang.
3. **Follow-up** — aktivitas tindak lanjut awal dicatat. Follow-up bukan Kunjungan New.
4. **Kesepakatan Pengajuan** — nama ini menggantikan istilah “Closing Kesepakatan”. Tahap dimulai saat calon debitur setuju melanjutkan pengajuan dan berakhir saat proses pengumpulan persyaratan dimulai.
5. **Collect Data** — AO mengumpulkan persyaratan pengajuan. Berkas yang masih kurang tetap berada di tahap ini dan tidak otomatis ditolak.
6. **SLIK/RAC** — Pada swimlane usulan, tahap Collect Data di lane AO Kredit mencakup **status SLIK**. Proposal menempatkan RAC pada lane tersendiri dengan keterangan **jika analis ditetapkan**. Karena itu, SLIK menjadi gerbang sebelum prospek lanjut, sedangkan RAC bersyarat.
   - Jika status/hasil SLIK belum tersedia atau data belum lengkap, prospek tetap pada tahap pemeriksaan. Hasil yang tidak memenuhi kriteria menutup prospek sebagai Rejected dengan alasan SLIK.
   - Jika analis ditetapkan, jalankan RAC. Jika tidak, catat status **Tidak Diperlukan**. Hasil RAC yang tidak memenuhi kriteria menutup prospek sebagai Rejected dengan alasan RAC.
   - AO memeriksa SLIK melalui sistem lain, kemudian memasukkan hasil/statusnya ke Visitin. Visitin mencatat hasil yang dimasukkan AO dan tidak melakukan pemeriksaan SLIK langsung.
   - RAC merupakan tahap di dalam alur Visitin dan dijalankan jika analis ditetapkan. Hasil RAC dicatat pada prospek di Visitin. Proposal tidak menetapkan secara rinci role pengguna yang menjalankan dan menyimpan hasil RAC.
7. **Survey** — masuk setelah pemeriksaan wajib lolos dan penugasan survey dibuat. Catat waktu penugasan secara terpisah dari waktu survey aktual. Keluar setelah survey terlaksana dan hasilnya lengkap.
8. **Analisa (SIAK)** — masuk setelah hasil survey lengkap dan berkas diteruskan ke analis. Keluar setelah analisa dan rekomendasi tercatat serta berkas siap ke Komite.
9. **Komite** — tahap ini mewakili proses/rapat Komite, bukan role pengguna Visitin. Tahap dimulai saat pengajuan didaftarkan untuk dibahas. AO mencatat hasil rapat Komite di Visitin. Penundaan atau pengembalian harus menyimpan alasan; berkas yang dikembalikan mencatat tahap tujuan.
10. **Closing** — nama tahap setelah Komite tetap **Closing**. Tahap ini mencatat status akhir pengajuan setelah keputusan Komite, termasuk disetujui, ditolak, atau dibatalkan.
11. **Pencairan Kredit** — dipantau sebagai tahap lanjutan yang terpisah untuk pengajuan disetujui, dengan realisasi ditautkan ke prospek asal.

## 5. Penutupan dan pengajuan ulang

Status akhir penutupan prospek adalah **Rejected**, dengan alasan terstruktur: **SLIK**, **RAC**, **Dokumen**, atau **Batal oleh calon debitur**. Simpan tahap terakhir, catatan, waktu penutupan, dan pegawai pencatat.

Alasan Dokumen dipakai bila proses benar-benar dihentikan karena persyaratan tidak terpenuhi. Kekurangan yang masih dapat dilengkapi tetap berstatus aktif di Collect Data.

Pengajuan ulang dibuat sebagai prospek baru yang ditautkan ke prospek lama. Masa tunggu atau syarat pengajuan ulang setelah hasil SLIK/RAC mengikuti kebijakan kredit yang berlaku; Visitin mencatat kebijakan tersebut dan tidak menetapkan masa tunggu sendiri.

## 6. Penugasan dan SLA usulan

- Prospek reguler berstatus **Menunggu Penugasan** sampai pejabat penugasan menetapkan AO.
- Usulan batas penugasan: maksimal **1 hari kerja** sejak prospek dicatat.
- Usulan batas tindak lanjut pertama AO: maksimal **1 hari kerja** sejak penugasan.
- Prospek existing mengikuti alur terpisah yang dimulai Kabid Pemasaran; perlakuan penugasan dan SLA untuk alur existing perlu ditetapkan terpisah.
- Jika batas terlewati, tandai terlambat dan tampilkan di antrean pejabat untuk tindak lanjut atau pengalihan. Simpan riwayat pengalihan dan alasannya.
- Dashboard membedakan waktu menunggu penugasan dari waktu menunggu tindakan AO.

Angka tersebut adalah usulan awal dan perlu disepakati Divisi Pemasaran sebelum menjadi SLA resmi.

## 7. Kunjungan dan atribusi pencairan

Satu ID prospek/pengajuan menjadi penghubung antara kunjungan, pipeline, dan pencairan.

- Kunjungan **New** dihitung satu kali untuk satu prospek, pada kunjungan pertama yang benar-benar terlaksana. Kunjungan berikutnya pada prospek yang sama dihitung sebagai **Follow-up**.
- Prospek yang belum dikunjungi tidak menambah hitungan Kunjungan New.
- AO asal adalah AO yang tercatat saat Kunjungan New pertama. Pengalihan dicatat dan AO saat ini menjadi pemilik tindak lanjut setelah pengalihan. Pelaporan dapat membedakan kontribusi AO asal dari beban kerja pemilik saat ini.
- Bila beberapa AO mengunjungi prospek yang sama, Kunjungan New valid pertama menjadi atribusi AO asal. Kunjungan AO lain dicatat sebagai Follow-up atau aktivitas kolaborasi.
- Pencairan ditautkan ke prospek asal. NOA dihitung dari rekening pencairan unik yang tertaut; nominal memakai plafon yang benar-benar dicairkan.
- Jendela atribusi **90 hari kalender sejak Kunjungan New pertama** adalah kandidat awal untuk diuji pada data historis, bukan standar final.
- Pengajuan ulang atau kebutuhan kredit baru memakai prospek baru. Kunjungan New dihitung kembali hanya jika ada kunjungan awal yang benar-benar terjadi untuk prospek baru.

## 8. Definisi waktu pipeline dan forecasting

Setiap tahap memiliki kriteria masuk dan keluar sebagaimana di bagian 4, dengan waktu masuk/keluar, pemilik, dan alasan jeda/perpindahan tercatat. Putaran kembali, misalnya permintaan dokumen tambahan dari analis, dicatat sebagai riwayat dan tidak menghapus waktu proses sebelumnya.

Forecasting dapat memakai tahap dan nilai pengajuan, tetapi peluang per tahap sebaiknya baru ditetapkan setelah tersedia data historis yang cukup. Keterlambatan dan waktu tunggu perlu dapat dipisahkan dari waktu pengerjaan aktual, khususnya pada Survey.

## 9. Pengukuran kinerja AO

Rancangan usulan Divisi Pemasaran memuat tiga ukuran utama:

- **Daily New Visit** — Kunjungan New dibagi hari kerja efektif.
- **Conversion Rate** — NOA pencairan yang teratribusi dibagi Kunjungan New yang memenuhi aturan jendela atribusi.
- **Average Ticket Size** — plafon pencairan aktual dibagi NOA pencairan.

Kuadran menggunakan dua sumbu: Daily New Visit dengan ambang usulan 3 per hari dan Conversion Rate dengan ambang usulan 20%.

| Kuadran | Aktivitas | Efektivitas | Fokus pembinaan |
|---|---|---|---|
| I — Top Performer | Tinggi (≥3) | Tinggi (≥20%) | Maintain & Optimize |
| II — High Potential | Rendah (<3) | Tinggi (≥20%) | Increase Activity |
| III — Busy but Low Result | Tinggi (≥3) | Rendah (<20%) | Improve Effectiveness |
| IV — Low Performer | Rendah (<3) | Rendah (<20%) | Performance Improvement |

Ambang 3 kunjungan dan 20% conversion merupakan usulan awal. Penilaian perlu mempertimbangkan hari kerja efektif, beban kerja, wilayah, segmen, tren beberapa bulan, serta kualitas kredit. Posisi kuadran tidak langsung menjadi dasar sanksi atau insentif. Average Ticket Size merupakan karakteristik hasil pemasaran, bukan ukuran kualitas kredit.

## 10. Hal yang masih memerlukan pengesahan

- Role yang menjalankan dan mencatat hasil RAC di Visitin saat analis ditetapkan.
- Format hasil rapat Komite yang dicatat AO dan data wajib untuk tiap keputusan.
- Kriteria kelulusan SLIK dan kapan RAC wajib ditetapkan.
- Alasan serta kebijakan masa tunggu untuk pengajuan ulang setelah penolakan.
- SLA resmi penugasan dan tindak lanjut.
- Jendela atribusi pencairan dan definisi pencairan yang digunakan untuk NOA/plafon.
- Validasi historis ambang Daily New Visit 3 dan Conversion Rate 20%.
- Peran data inti, sumber pencairan aktual, serta akses pengguna untuk tiap aksi.
