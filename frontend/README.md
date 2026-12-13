# Visitin Collection UI

Frontend React + Vite dengan komponen shadcn/ui. PHP tetap menangani SSO, sesi, dan API. Spesifikasi UI MVP 1 ada di [`../docs/product/PRD-UI-Penagihan.md`](../docs/product/PRD-UI-Penagihan.md).

## Preview UI

```powershell
cd frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

Buka `http://127.0.0.1:5173/` untuk preview visual. Untuk memakai source React terbaru bersama sesi PHP dan data workbook pada URL aplikasi, set `VISITIN_FRONTEND_DEV_SERVER=http://127.0.0.1:5173` di `api/.env`, lalu buka `http://localhost/visitin-ao/collection/hapus-buku`. Pertahankan Vite tetap berjalan saat memakai mode ini; Apache kembali memakai `frontend/dist` jika server Vite berhenti.

## Jalankan lewat PHP lokal

Build baru dijalankan setelah UI siap dirilis.

Dengan Apache/XAMPP dan Vite aktif, buka `http://localhost/visitin-ao/`. Pada host lokal, `index.php` menyajikan source React dari Vite untuk login, home, dan rute `/collection/*`; halaman PHP lama tetap dilayani router. Prototype data contoh ini tidak disajikan pada domain production. Login React memakai endpoint PHP `/api/?action=login`, cookie/sesi server, dan konfigurasi mode SSO dari environment PHP. Kredensial aplikasi serta JWT tidak dikirim ke frontend.

Daftar Hapus Buku lokal memakai tabel `collection_ph_unhandled` melalui endpoint sesi PHP `collection_ph_list`. Endpoint hanya aktif untuk host loopback ketika `COLLECTION_PH_LOCAL_DATA_ENABLED=true`, dan tetap memeriksa izin menu Hapus Buku dari RBAC. Salin pengaturan ini hanya ke environment lokal; `.env.example` sengaja menonaktifkannya.

Rute prototipe: `/collection/hapus-buku`, `/collection/be`, `/collection/fe`, dan `/collection/sc`. Detail, form aktivitas, serta riwayat dapat dibuka melalui tautan di daftar.
