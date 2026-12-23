# Roadmap Implementasi Pemasaran Kredit Visitin

**Status:** Rancangan implementasi, belum ada perubahan kode  
**Acuan konsep:** [`PRD-KONSEP-PEMASARAN-KREDIT.md`](PRD-KONSEP-PEMASARAN-KREDIT.md)

## Asumsi awal

- Area Kredit dianggap belum memiliki fitur bisnis dan dibangun sebagai modul baru di dalam Visitin.
- Shell aplikasi, login/session, komponen UI umum, koneksi database Visitin, dan mekanisme RBAC umum dapat dipakai bila memang tersedia dan sesuai.
- Satu prospek/pengajuan adalah satu entitas yang bergerak dari fase Prospek ke Pipeline. Detail keputusan konsep ada pada dokumen acuan.
- Implementasi dibagi menjadi irisan yang dapat ditinjau. Setiap fase memiliki kriteria selesai sebelum fase berikutnya mengambil ketergantungan baru.
- Integrasi yang belum memiliki pemilik, akses, atau kontrak tidak diasumsikan tersedia.

## Fase 0 — Konfirmasi kebutuhan dan batas produk

**Tujuan:** Mengunci aturan yang memengaruhi data, akses, dan proses sebelum struktur teknis dibangun.

**Pekerjaan:**

- Petakan peran: penginput, pejabat penugasan, AO Kredit, analis/pelaksana RAC, pimpinan, dan admin. AO memeriksa SLIK di sistem lain dan memasukkan hasil/statusnya ke Visitin; Visitin tidak memeriksa SLIK langsung. RAC adalah tahap di dalam alur Visitin dan dilakukan jika analis ditetapkan; role pengguna yang menjalankan serta mencatat hasil RAC perlu dikonfirmasi. Komite adalah rapat/proses; AO mencatat hasilnya, bukan akun role Komite.
- Tetapkan cakupan data per cabang/wilayah/pusat dan siapa yang dapat melihat atau mengubah setiap tahap.
- Konfirmasi definisi prospek reguler/existing, pengajuan ulang, prospek duplikat, serta siapa AO asal. Form Tambah Prospek hanya untuk reguler; jalur existing dimulai terpisah oleh Kabid Pemasaran.
- Konfirmasi kebijakan SLIK/RAC, otoritas pencatatan hasil, dan aturan penolakan/pengajuan ulang.
- Putuskan apakah SLA satu hari kerja dan jendela atribusi 90 hari menjadi target awal uji coba atau diganti.
- Pastikan sumber nilai/plafon pengajuan dan pencairan aktual.

**Hasil:** Glosarium/status, matriks peran dan izin, aturan transisi tahap, daftar kontrak eksternal, serta daftar keputusan yang belum disetujui.

**Selesai jika:** Pemilik proses menyetujui istilah dan batas izin; item yang belum ada pemiliknya tidak disamarkan sebagai keputusan final.

## Fase 1 — Rancangan alur dan pengalaman pengguna

**Tujuan:** Mengubah konsep menjadi layar dan aksi yang dapat ditinjau sebelum implementasi.

**Pekerjaan:**

- Rancang lima menu utama: Ringkasan, Prospek, Penugasan AO, Pipeline Kredit, Agenda AO.
- Rancang halaman Detail Prospek sebagai tujuan dari daftar Prospek dan Pipeline, bukan menu keenam.
- Buat alur tugas untuk penginput, pejabat penugasan, AO, pemeriksa SLIK/RAC, analis, dan pimpinan. AO mencatat hasil rapat Komite.
- Tentukan tampilan list/filter, indikator umur tahap, antrean terlambat, timeline, serta status kosong/loading/error/akses ditolak.
- Rancang tampilan mobile untuk input prospek, catat kunjungan, dan tindak lanjut lapangan.

**Hasil:** Peta navigasi, wireframe desktop/mobile, spesifikasi aksi per layar, dan teks status.

**Selesai jika:** Pengguna dapat menelusuri satu prospek dari input sampai Closing melalui rancangan tanpa langkah yang tidak memiliki pemilik.

## Fase 2 — Model data dan kontrak internal

**Tujuan:** Membuat sumber kebenaran untuk lifecycle dan riwayat sebelum membangun UI penuh.

**Model minimum:**

- `credit_prospects`: satu baris per peluang/pengajuan, referensi prospek sebelumnya untuk pengajuan ulang, sumber reguler/existing, AO asal, pemilik saat ini, tahap/status, nilai rencana, dan metadata.
- `credit_stage_history`: tahap asal/tujuan, waktu, aktor, pemilik tahap, alasan jeda/kembali/pengalihan.
- `credit_activities`: Kunjungan New, Follow-up, metode, hasil, waktu, prospek, dan AO terkait.
- `credit_assignments`: penugasan, waktu jatuh tempo, konfirmasi/tindakan AO, pengalihan, dan alasan.
- Catatan pemeriksaan SLIK/RAC dengan referensi hasil dan akses terbatas; dokumen sensitif disimpan melalui mekanisme akses aman, bukan URL publik.
- Hasil Survey, Analisa, rapat Komite (dicatat oleh AO), Closing, dan referensi pencairan sebagai catatan bertahap yang memiliki audit trail.
- Referensi rekening pencairan dan atribusi yang mempertahankan ID prospek serta asal AO.

**Pekerjaan:**

- Definisikan status dan validasi transisi di server, termasuk izin AO untuk mencatat hasil rapat Komite.
- Definisikan kontrak endpoint internal untuk list/detail/create/update, assignment, aktivitas, pemeriksaan, transisi tahap, reporting, dan audit.
- Terapkan pagination/filter/sort, scope otorisasi server-side, validasi input, dan format error konsisten.
- Definisikan cara menghitung hari kerja dan kalender libur untuk SLA.

**Hasil:** ERD/logical schema, kontrak endpoint, matriks izin per aksi, dan strategi migrasi.

**Selesai jika:** Semua kebutuhan layar memiliki field dan aksi sumber data yang jelas; tidak ada transisi penting yang hanya ditegakkan frontend.

## Fase 3 — Fondasi modul dan akses

**Tujuan:** Menyiapkan kerangka teknis yang aman dan dapat dikembangkan.

**Pekerjaan:**

- Tambahkan migrasi tabel serta indeks untuk pencarian, tahap, kantor, AO, dan waktu.
- Implementasikan pemeriksaan izin dan cakupan data di backend.
- Buat service/repository dan endpoint dasar prospek serta riwayat tahap.
- Tambahkan event/audit log untuk perubahan pemilik, tahap, hasil pemeriksaan, dan penutupan.
- Siapkan fixtures pengembangan yang jelas dilabeli sebagai data simulasi; jangan gunakan sebagai data production.

**Hasil:** Modul backend dasar, migrasi, guard akses, dan operasi baca/tulis prospek yang terotorisasi.

**Selesai jika:** Prospek hanya dapat dibaca/diubah sesuai scope dan semua transisi menghasilkan riwayat audit.

## Fase 4 — Prospek dan Detail Prospek

**Tujuan:** Menyediakan alur pencatatan dan satu tempat untuk memahami riwayat prospek.

**Pekerjaan:**

- Bangun list Prospek dan form input prospek reguler untuk semua karyawan yang berizin.
- Rancang jalur prospek existing terpisah yang dimulai Kabid Pemasaran; jangan gabungkan pilihan existing ke form reguler.
- Dukung pencarian/duplikasi dan tautan pengajuan ulang sesuai keputusan fase 0.
- Tampilkan status menunggu penugasan, Kesepakatan Pengajuan, Collect Data, SLIK/RAC, dan hasil akhir.
- Bangun Detail Prospek dengan timeline, data utama, riwayat aktivitas, catatan, pengalihan, dan hasil keputusan.
- Simpan jeda, hasil, alasan penutupan, waktu, dan aktor.

**Hasil:** Alur prospek awal end-to-end tanpa ketergantungan pada integrasi pencairan.

**Selesai jika:** Pengguna berizin dapat mencatat prospek dan menelusuri riwayat satu ID prospek; prospek ditolak/ditutup tetap dapat dibaca sebagai riwayat.

## Fase 5 — Penugasan AO dan SLA

**Tujuan:** Mengelola antrean reguler dan tanggung jawab AO.

**Pekerjaan:**

- Bangun antrean Penugasan AO dengan filter umur, cabang, asal, dan tenggat.
- Terapkan penugasan reguler. Alur existing dari Kabid Pemasaran mengikuti aturan penugasan terpisah yang disepakati.
- Catat batas waktu, pengingat, keterlambatan, konfirmasi/tindakan pertama, dan pengalihan.
- Pisahkan waktu menunggu penugasan dari waktu menunggu tindak lanjut AO.

**Hasil:** Alur assignment yang bisa diaudit dan antrean yang menunjukkan item perlu tindakan.

**Selesai jika:** Perhitungan waktu mengikuti kalender kerja yang disetujui dan pengalihan tidak menghapus riwayat pemilik sebelumnya.

## Fase 6 — Gate SLIK/RAC dan penutupan

**Tujuan:** Menjamin prospek tidak maju tanpa pemeriksaan wajib yang berlaku.

**Pekerjaan:**

- Implementasikan pemeriksaan SLIK sebagai gerbang dan status belum lengkap/tidak memenuhi/memenuhi.
- Implementasikan RAC kondisional dengan status Tidak Diperlukan bila tidak ditetapkan.
- Batasi input/keputusan menurut otoritas peran.
- Implementasikan penutupan Rejected dengan alasan SLIK, RAC, Dokumen, atau Batal oleh calon debitur.
- Pisahkan berkas kurang yang masih ditindaklanjuti di Collect Data dari penutupan karena dokumen.
- Cegah edit hasil pemeriksaan/penutupan tanpa izin dan simpan perubahan sebagai audit trail.

**Hasil:** Gate pemeriksaan dan jalur reject yang eksplisit.

**Selesai jika:** Tiap transisi memiliki keputusan pemeriksaan yang sah, alasan reject wajib, dan tidak ada jalan bypass dari frontend/API.

## Fase 7 — Pipeline Kredit dan Agenda AO

**Tujuan:** Mengelola pekerjaan setelah gate pemeriksaan.

**Pekerjaan:**

- Bangun list Pipeline dari Survey, Analisa, proses/rapat Komite, dan Closing.
- Tampilkan umur tahap, pemilik, nilai pengajuan, tenggat, status tertahan, dan alasan pengembalian.
- Tambahkan transisi maju/kembali yang sah dan simpan setiap iterasi.
- Bangun Agenda AO sebagai tampilan aktivitas/tindak lanjut yang perlu dilakukan, dengan tautan ke Detail Prospek.
- Closing mencatat hasil Komite dan status akhir; pencairan tetap menjadi lanjutan terpisah.

**Hasil:** Daftar kerja pipeline dan agenda yang membaca entitas prospek yang sama.

**Selesai jika:** Prospek tidak dibuat ulang saat masuk pipeline dan tahap/waktu/riwayat dapat dilacak.

## Fase 8 — Aktivitas New/Follow-up dan kinerja

**Tujuan:** Menyediakan data aktivitas yang konsisten untuk evaluasi.

**Pekerjaan:**

- Implementasikan Kunjungan New satu kali per prospek pada kunjungan pertama yang benar-benar terjadi.
- Kunjungan berikutnya menjadi Follow-up; catat kolaborasi AO dan AO asal secara terpisah.
- Bangun metrik Daily New Visit, NOA teratribusi, Average Ticket Size, dan conversion cohort.
- Tampilkan kuadran sebagai alat pembinaan, dengan filter periode, hari efektif, cabang, AO, dan tren.
- Tampilkan data belum cukup atau periode atribusi belum matang. Jangan memberi label kinerja final pada kohort yang belum menyelesaikan jendela atribusi.
- Uji kandidat jendela 90 hari terhadap historis sebelum menjadikannya konfigurasi final.

**Hasil:** Dashboard kinerja yang menjelaskan definisi dan sumber angka.

**Selesai jika:** Angka dapat direkonsiliasi ke prospek/kunjungan/pencairan sumbernya dan tidak menghitung prospek atau rekening ganda.

## Fase 9 — Integrasi pencairan aktual

**Tujuan:** Menghubungkan hasil pipeline dengan NOA dan nominal realisasi.

**Pekerjaan:**

- Dapatkan pemilik API/sumber data dan kontrak field pencairan.
- Bangun integrasi server-side dengan autentikasi, scope, pencatatan kegagalan, retry yang aman, serta rekonsiliasi.
- Tautkan rekening pencairan unik ke prospek dan simpan dasar atribusi.
- Terapkan jendela atribusi yang sudah disahkan dan catat pencairan yang tidak dapat dipasangkan sebagai exception untuk ditinjau.

**Hasil:** Pencairan aktual tampil pada Detail Prospek dan agregat kinerja.

**Selesai jika:** Sampel data dapat direkonsiliasi dengan sumber resmi dan akses sensitif tidak dikirim ke browser.

## Fase 10 — Dashboard pimpinan dan penyelesaian produk

**Tujuan:** Menyajikan kondisi pemasaran kredit untuk tindakan manajemen.

**Pekerjaan:**

- Gabungkan ringkasan prospek, backlog assignment, SLA, funnel, tahap macet, aktivitas, conversion, plafon, dan kuadran.
- Tambahkan histori perpindahan kuadran, early warning, dan action plan dengan target/pemilik/pemeriksaan ulang.
- Terapkan pembatasan scope cabang/wilayah/pusat dan pilihan filter yang konsisten.
- Rapikan responsive, empty/loading/error/permission states, audit, ekspor jika disetujui, dan panduan pengguna.
- Lakukan review UAT dengan role yang mewakili alur; rekonsiliasi metrik dan audit trail sebelum rilis.

**Hasil:** Modul Pemasaran Kredit siap dipakai pada scope yang disetujui.

**Selesai jika:** Pemilik proses menyetujui alur dan angka; role pengguna dapat menyelesaikan tugasnya; data dan hasil ukur dapat ditelusuri; rollout dan dukungan operasional siap.

## Urutan rilis yang disarankan

1. **Rilis internal alur dasar:** Fase 0–5 — Prospek, Detail, dan assignment dengan data inti Visitin.
2. **Rilis workflow kredit:** Fase 6–7 — gate SLIK/RAC, reject, Pipeline, dan Agenda.
3. **Rilis pengukuran:** Fase 8 — aktivitas dan kinerja dengan status atribusi yang transparan.
4. **Rilis integrasi dan manajemen:** Fase 9–10 — pencairan aktual, dashboard pimpinan, dan rollout.

Urutan rilis dapat berubah bila kontrak sumber SLIK/RAC atau pencairan memerlukan implementasi lebih awal.

## Informasi yang diperlukan sebelum implementasi

1. **Peran dan scope:** peran final apa saja, dan apakah scope data berbasis kantor, wilayah, AO, atau kombinasi?
2. **SLIK/RAC:** AO memeriksa SLIK di sistem lain dan memasukkan hasil/status ke Visitin. RAC adalah tahap di Visitin jika analis ditetapkan. Role siapa yang menjalankan dan mencatat hasil RAC, dan apa aturan status lolos/tidak lolos serta pengajuan ulang?
3. **Komite:** field apa yang wajib dicatat AO setelah rapat, misalnya keputusan, tanggal rapat, syarat, plafon yang disetujui, dan alasan jika ditolak/ditunda?
4. **Pencairan:** sistem/API mana yang menjadi sumber resmi NOA dan nominal aktual, siapa pemiliknya, dan apakah kontrak akses sudah tersedia?
5. **SLA dan metrik:** apakah 1 hari kerja untuk assignment/tindak lanjut dan 90 hari atribusi boleh dipakai sebagai nilai awal uji coba? Bagaimana kalender libur dan hari efektif ditentukan?
6. **Prospek:** field minimum apa yang wajib saat pencatatan reguler, bagaimana mengidentifikasi duplikat, bagaimana membedakan customer yang sama dengan kesempatan kredit yang berbeda, dan apa langkah awal alur existing yang dimulai Kabid Pemasaran?
7. **Dokumen:** dokumen apa yang dikumpulkan, apakah perlu unggah ke Visitin, di mana penyimpanannya, dan siapa yang boleh mengaksesnya?
