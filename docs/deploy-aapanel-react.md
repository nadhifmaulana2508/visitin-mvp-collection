# Deploy Visitin React + PHP di aaPanel

Visitin tetap memakai PHP untuk sesi, autentikasi SSO, API, dan akses database. Halaman `/login` dan halaman React lain disajikan dari build `frontend/dist` melalui `index.php`, sehingga konteks sesi tetap disiapkan oleh server. Jangan arahkan `/login` langsung ke `frontend/dist/index.html` lewat fitur Redirect aaPanel.

## Sebelum deploy

1. Buat backup website dan database melalui aaPanel.
2. Pastikan document root website menunjuk ke root repository, yaitu folder yang berisi `index.php`, `api/`, dan `frontend/`.
3. Deploy branch `main` dari repository Visitin. Folder `frontend/dist` tidak disimpan di Git; buat ulang di server dengan `npm run build` setelah pull.
4. Pastikan PHP-FPM website aktif dan memakai PHP 8 atau lebih baru.
5. Setelah snapshot PH dan tabelnya tersedia di database Visitin server, aktifkan `COLLECTION_PH_DATA_ENABLED=true` di `api/.env`. Tanpa flag ini endpoint PH tetap memberi 404. Flag lama `COLLECTION_PH_LOCAL_DATA_ENABLED` masih dibaca sebagai fallback.

Untuk membuat build dari root repository tanpa masuk ke folder `frontend`, jalankan:

```bash
npm run build
```

Script root memasang dependency sesuai `frontend/package-lock.json`, lalu menjalankan build React. Perintah ini membutuhkan Node.js `20.19+` atau `22.12+`. Build menghasilkan `frontend/dist/`; Node.js hanya dibutuhkan saat membangun frontend, sedangkan server web tetap menjalankan PHP dan menyajikan aset build sebagai file statis.

## URL rewrite Nginx aaPanel

aaPanel tidak membaca `.htaccess` saat website memakai Nginx. Buka **Website → pilih website → URL Rewrite**, buat/pilih template Nginx, lalu gunakan:

```nginx
location / {
    try_files $uri $uri/ /index.php?$query_string;
}
```

Simpan dan gunakan **Test config** aaPanel sebelum menerapkan. Pertahankan konfigurasi PHP-FPM yang dibuat aaPanel; jangan menambahkan blok PHP-FPM kedua. Jika website memakai Apache, aturan route tetap memakai `.htaccess` di root repository.

## Cek setelah deploy

- Buka `/login`: harus menampilkan login React. Jika build tidak ada, aplikasi sekarang mengembalikan `503` yang menjelaskan build perlu dipasang, bukan menampilkan login PHP lama.
- Pastikan file JS/CSS yang dirujuk dari `/frontend/dist/assets/` merespons `200`.
- Buka `/api/?action=whoami` tanpa sesi: harus tetap memberi respons JSON dari PHP, bukan diarahkan ke HTML React.
- Buka route React secara langsung, misalnya `/home` setelah login, lalu refresh untuk memastikan Nginx meneruskannya ke `index.php`.
- Periksa access log dan error log website aaPanel bila route atau aset gagal dimuat.

## Catatan untuk domain yang masih menampilkan login PHP

Jika `/login` masih menampilkan halaman Bootstrap, server belum menjalankan checkout terbaru: halaman PHP lama dan file Bootstrap sudah dihapus dari repository. Pastikan document root menunjuk ke checkout yang benar, branch `main` sudah diperbarui, `index.php` memuat perubahan terbaru, lalu jalankan `npm run build`. Fitur **Redirect** domain aaPanel tidak menggantikan URL rewrite aplikasi.
