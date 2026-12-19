# Pola UI Rekap Collection

Gunakan pola ini untuk halaman rekap aktivitas Collection, termasuk Rekap Kunjungan PH dan Rekap Kunjungan Kredit.

- Ringkasan memakai `VisitinKpis`; angka dan tren diambil dari ringkasan API dengan filter yang sama seperti daftar.
- Daftar memakai `VisitinTable` varian `standard`, pencarian sebaris, filter tanggal bersama, filter kolom, reset, dan pagination bersama.
- Fitur ekspor tetap di toolbar bila endpoint ekspor tersedia.
- Tabel desktop dan kartu mobile memakai satu sumber data dan tidak tampil bersamaan.
- Kartu mobile menampilkan identitas utama, hasil tindakan, konteks kunjungan, alamat, lalu nominal.
- Kode hasil kunjungan memakai `CollectionVisitActionBadge`, dengan warna dan ikon berdasarkan kode, bukan status turunan dari API.
- Filter khusus domain, seperti snapshot closing dan actual, tetap tersedia di panel filter. Filter tanggal aktivitas mengatur tanggal catatan kunjungan.
- Jangan menampilkan scope, footer, atau kontrol khusus yang tidak membantu alur rekap.
