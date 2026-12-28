# Visitin Collection UI

Frontend React + Vite dengan komponen shadcn/ui. PHP tetap menangani SSO, sesi, dan API. Spesifikasi UI MVP 1 ada di [`../docs/product/PRD-UI-Penagihan.md`](../docs/product/PRD-UI-Penagihan.md).

Untuk tabel standar reusable di halaman baru, gunakan [`VisitinTable`](../docs/product/VISITIN-TABLE-STANDARD.md) (`@/components/data-table`).
Untuk ringkasan KPI reusable di halaman baru, gunakan [`VisitinKpis`](../docs/product/VISITIN-KPI-STANDARD.md) (`@/components/visitin-kpis`).

## Preview UI

```powershell
cd frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

Buka `http://127.0.0.1:5173/` untuk preview visual. Untuk memakai source React terbaru bersama sesi PHP dan data aplikasi, set `VISITIN_FRONTEND_DEV_SERVER=http://127.0.0.1:5173` di `api/.env`, lalu buka route aplikasi lewat PHP. Pertahankan Vite tetap berjalan saat memakai mode ini; PHP menyajikan `frontend/dist` jika server Vite berhenti.

## Jalankan lewat PHP lokal

Build production dibuat dari root repository dengan `npm run build`.

Dengan Apache/XAMPP dan Vite aktif, buka root aplikasi lokal. `index.php` menyajikan source React dari Vite; tanpa Vite, PHP menggunakan build `frontend/dist`. Login React memakai endpoint PHP `/api/?action=login`, cookie/sesi server, dan konfigurasi mode SSO dari environment PHP. Kredensial aplikasi serta JWT tidak dikirim ke frontend.

Daftar Hapus Buku lokal memakai tabel `collection_ph_unhandled` melalui endpoint sesi PHP `collection_ph_list`. Endpoint hanya aktif untuk host loopback ketika `COLLECTION_PH_LOCAL_DATA_ENABLED=true`, dan tetap memeriksa izin menu Hapus Buku dari RBAC. Salin pengaturan ini hanya ke environment lokal; `.env.example` sengaja menonaktifkannya.

Rute Hapus Buku: `/hapus-buku`, `/hapus-buku/kunjungan`, `/hapus-buku/janji-bayar`, `/hapus-buku/laporan`, `/hapus-buku/progres-mapping`, dan `/hapus-buku/account-handle`. Menu BE, FE, dan SC berada di area Kredit. Rute lama Hapus Buku tetap mengalihkan ke alamat baru.
