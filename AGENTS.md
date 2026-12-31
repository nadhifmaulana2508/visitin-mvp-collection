# Aturan Kerja Repository

## Migrasi database wajib lewat satu pintu

Setiap perubahan tabel, kolom, index, constraint, trigger, atau data referensi yang menjadi bagian dari skema aplikasi wajib bisa diterapkan melalui:

```bash
npm run db:migrate
```

Perintah tersebut adalah jalur resmi untuk developer lokal dan environment deploy. Perintah menjalankan bootstrap database Visitin bila belum ada, kemudian menjalankan seluruh migrasi terpusat. Jangan meminta pengguna menjalankan file migrasi PHP atau SQL satu per satu.

### Prosedur setiap perubahan database

1. Tentukan apakah perubahan memang membutuhkan migrasi. Perubahan UI/API tanpa perubahan skema tidak perlu menambah migrasi.
2. Untuk perubahan skema baru, buat file migrasi baru di `database/` dengan nama yang jelas. Jangan mengandalkan perubahan pada file migrasi lama untuk mengubah database yang sudah pernah menjalankannya.
3. Daftarkan dan panggil migrasi baru dari `database/run_build_migrations.php` pada posisi yang sesuai dependensi. Runner ini adalah registry migrasi aplikasi yang dipakai oleh perintah resmi.
4. Buat migrasi aman dijalankan berulang: periksa keberadaan tabel/kolom/index sebelum menambahkannya, gunakan pola idempotent untuk data referensi, dan pastikan kondisi setelah migrasi sukses sama pada database baru maupun database lama.
5. Jaga data yang sudah ada. Jangan menghapus, mengosongkan, mengganti nama, atau mengubah tipe data secara destruktif tanpa migrasi transisi yang mempertahankan data dan kompatibilitas aplikasi.
6. Pastikan urutan dependensi benar. Tabel/kolom yang diperlukan harus tersedia sebelum migrasi atau kode sesudahnya menggunakannya.
7. Jalankan `npm run db:migrate` dan periksa hasilnya. Perbaiki migrasi sampai perintah tersebut selesai sukses. Jika ada perubahan frontend/backend yang relevan, jalankan pemeriksaan build yang sesuai juga.
8. Sertakan migrasi dan registrasinya dalam perubahan kode yang sama. Jangan tinggalkan langkah database manual yang tidak tercakup perintah resmi.

### Batasan dan keamanan

- `database/run_migration_dpk.php` hanya bootstrap database dan skema dasar kompatibilitas. Jangan menjadikannya satu-satunya tempat untuk migrasi fitur baru.
- `database/run_build_migrations.php` wajib mempertahankan pemeriksaan koneksi agar migrasi hanya menargetkan database Visitin yang sama dengan `DB_NAME`, bukan Monbis.
- Jangan melewati atau melemahkan pemeriksaan target database agar migrasi berhasil.
- Jangan menjalankan migrasi terhadap database lain atau production tanpa instruksi eksplisit pemilik environment.
- Jangan menambahkan kredensial, data rahasia, atau nilai environment ke migrasi.
- Jika migrasi gagal, hentikan klaim sukses, tampilkan error yang relevan, lalu perbaiki penyebabnya sebelum menyelesaikan tugas.

Panduan ini berlaku untuk semua perubahan dan agen coding di repository. Rincian command terdapat di `README.md` bagian **Build dan migrasi skema**.
