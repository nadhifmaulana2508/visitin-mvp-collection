# Visitin AO

**Sistem E-Prospek, Kunjungan & Pengelolaan Nasabah untuk Account Officer**

Aplikasi web responsif (mobile + tablet + desktop) untuk mengelola prospek bisnis, kunjungan nasabah, mapping debitur, dan monitoring pipeline kredit.

## Status Aplikasi

Frontend aplikasi menggunakan React + Vite dan disajikan melalui `index.php`. PHP tetap menangani sesi, autentikasi, API, dan koneksi database. Halaman PHP lama beserta Bootstrap sudah dihapus; API dan migrasi database tetap dipertahankan.

| Area | Status aktual | Catatan |
|---|---|---|
| Frontend | React + Vite | Build disimpan lokal di `frontend/dist` dan dibuat dengan `npm run build` dari root repository. |
| Backend | PHP native | Menangani sesi, autentikasi, API, RBAC, dan akses database. |
| Data | MySQL | Skema dan skrip migrasi tetap berada di `database/`; konfigurasi rahasia berada di `api/.env`. |

Rancangan produk dan kontrak API dicatat pada `docs/product/`.

---

## Status Pengembangan

| Modul | Status | Keterangan |
|-------|--------|------------|
| E-Prospek (FE+BE) | Berjalan | CRUD, filter, report, lifecycle, dan pipeline existing perlu QA/refactor |
| Auth | Development fallback | SSO SIMPEG belum final, dummy/local fallback masih tersedia |
| Frontend | React + Vite | Halaman aplikasi menggunakan route React dari `frontend/src`. |
| Database | Visitin lokal | Schema aplikasi tersimpan terpisah dari Monbis; SIMPEG tetap sumber data pegawai |
| Kunjungan & Mapping | UI sebagian | Integrasi BE dan penggantian dummy belum selesai |
| SSO SIMPEG | Pending | Menunggu konfigurasi serta pengujian environment production |

---

## Quick Start

### Menjalankan lokal (macOS/Linux)

Konfigurasi environment disimpan di `api/.env` dan diabaikan Git. Periksa host, user, dan password MySQL di file tersebut. Nilai bawaan memakai MySQL pada `127.0.0.1:3306` dengan user `root` tanpa password.

```bash
# Bootstrap database Visitin, jalankan semua migrasi, lalu build React
npm run build

# Jalankan PHP dengan front controller agar route seperti /login berfungsi
php -S 127.0.0.1:8080 index.php
```

Buka `http://127.0.0.1:8080`. Jika ingin hot reload, jalankan `npm --prefix frontend run dev` di terminal kedua; `api/.env` mengarahkan front controller ke Vite pada port 5173.

Login tetap memerlukan `SSO_APP_TOKEN` yang valid untuk endpoint SSO dev. Jika token belum tersedia, halaman lokal tetap dapat dibuka, tetapi autentikasi tidak akan berhasil. Koneksi SIMPEG diperlukan oleh fitur yang membaca profil pegawai; sesuaikan `SIMPEG_DB_NAME` dengan database lokal yang tersedia.

### Menjalankan dari clone baru

```bash
# 1. Clone
git clone https://github.com/nadhifmaulana2508/visitin-mvp-collection.git
cd visitin-mvp-collection

# 2. Edit api/.env untuk konfigurasi MySQL dan kredensial SSO dev bila tersedia

# 3. Buat database Visitin bila belum ada, terapkan semua migrasi, lalu build React
npm run build

# 4. Jalankan lokal
php -S localhost:8080
# Akses: http://localhost:8080/
```

> Migration membuat database lokal Visitin beserta tabel prospek. Data dari Monbis tidak disalin; integrasi Monbis dapat ditambahkan lewat API yang disediakan.

### Build dan migrasi skema

`npm run build` dari root repository menjalankan migrasi skema Visitin terlebih dahulu, lalu membuat `frontend/dist`. Dependency frontend dipasang saat pertama kali build atau saat `frontend/package-lock.json` berubah. Migrasi menyiapkan tabel dan menambah kolom/index yang belum ada; pada data PH lama, `created` yang kosong diberi tanggal snapshot `2026-11-30` satu kali agar rekening tetap bisa ditampilkan. Migrasi menolak koneksi jika nama database tidak sama dengan `DB_NAME`, tidak mengandung `visitin`, atau terdeteksi sebagai Monbis. Atur `PHP_CLI` jika PHP CLI tidak tersedia di `PATH` (contoh Windows: `C:\xampp\php\php.exe`; aaPanel biasanya mendeteksinya otomatis).

`npm run db:migrate` adalah satu perintah untuk membuat database Visitin bila belum ada, lalu menjalankan seluruh migrasi yang terdaftar di `database/run_build_migrations.php` sesuai urutan dependensinya. Perintah ini aman dijalankan ulang. Daftarkan setiap skema atau perubahan migrasi baru di runner tersebut. `npm run build` menjalankan alur database yang sama sebelum membuat `frontend/dist`.

```bash
npm run build           # Migrasi DB Visitin, lalu build FE
npm run db:migrate      # Migrasi DB saja
npm run build:frontend  # Build FE saja, tanpa koneksi database
```

Build menghasilkan file statis React di `frontend/dist`; prosesnya tidak membuka browser dan tidak mengubah route/halaman yang sedang dibuka. Di aaPanel jalankan `npm run build` dari direktori repository setelah `api/.env` berisi konfigurasi database Visitin server. Pastikan server menyalin/menyajikan `frontend/dist` setelah build.

---

## Arsitektur

```
┌─────────────────────────────────────────────────┐
│              Browser (All Devices)                │
│        Mobile / Tablet / Desktop                 │
└────────────────────┬────────────────────────────┘
                     │
         ┌───────────┴───────────┐
         │                       │
  ┌──────▼──────────┐   ┌───────▼────────┐
  │ index.php       │   │ api/index.php   │
  │ React build +   │   │ API router      │
  │ PHP session     │   │                 │
  └─────────────────┘   └───────┬────────┘
                                │
                        ┌───────▼────────┐
                        │ routers/       │
                        │ controllers/   │
                        └───────┬────────┘
                                │
                    ┌───────────┴───────────┐
                    │                       │
             ┌──────▼──────┐       ┌───────▼───────┐
             │ Visitin DB  │       │ DB: SIMPEG    │
             │  (Prospek,  │       │ (Pegawai,     │
             │  Kunjungan) │       │  Jabatan)     │
             └─────────────┘       └───────────────┘
```

---

## Database

### Database lokal Visitin dan SIMPEG

| Database | Nama | Fungsi |
|----------|------|--------|
| **Visitin** | `visitin_ao_native_local` | Data prospek, kunjungan lokal, dan RBAC menu |
| **SIMPEG** | sesuai `.env` server | Data pegawai aktif existing (read-only) |

Data Monbis tidak disimpan di database Visitin. Fitur yang membutuhkan data Monbis akan memakai API saat endpoint-nya tersedia.

### Tabel di DB `visitin_ao_native_local`

| Tabel | Fungsi |
|-------|--------|
| `kode_kantor` | Master cabang 000-028 + korwil |
| `prospects` | Data prospek (kredit/tabungan/deposito/aset/existing) |
| `prospect_follow_ups` | Catatan follow up per prospek |
| `prospect_histories` | Audit trail perubahan status |
| `prospect_sla_logs` | Tracking durasi tiap tahap SLA kredit |

### Korwil Grouping

| Korwil | Range | Cabang |
|--------|-------|--------|
| Pusat | 000 | Kantor Pusat |
| Semarang | 001-007 | Utama, Rembang, Pati, Demak, Kendal, Salatiga, Kab.Semarang |
| Solo | 008-014 | Wonogiri, Surakarta, Karanganyar, Sukoharjo, Sragen, Boyolali, Magelang |
| Banyumas | 015-021 | Wonosobo, Purworejo, Kebumen, Banjarnegara, Purbalingga, Banyumas, Cilacap |
| Pekalongan | 022-028 | Kab.Tegal, Brebes, Kota Tegal, Pemalang, Kota Pekalongan, Kab.Pekalongan, Batang |

### Query Pegawai Aktif (dari SIMPEG)

```sql
SELECT k.kode_cabang AS kode_kantor, j.id_peg AS employee_id,
       p.nama AS full_name, p.nip AS nik, p.email, p.telp,
       k.nama_kantor AS branch_name, mj.nama_unit_kerja AS unit_kerja,
       mj.nama_jabatan AS job_position, mj.level, mj.group_jabatan
FROM tb_jabatan j
INNER JOIN tb_pegawai p ON j.id_peg = p.id_peg
INNER JOIN tb_master_jabatan mj ON CAST(j.kode_jabatan AS CHAR) = CAST(mj.kode_jabatan AS CHAR)
LEFT JOIN tb_kantor k ON j.unit_kerja = k.kode_kantor_detail
WHERE j.status_jab = 'Aktif';
```

---

## Environment (.env)

```env
# Pilih local untuk development, production untuk server live.
APP_ENV=local

# Audit Log: tampilkan menu untuk ID pegawai yang tercantum, termasuk saat belum ada data.
AUDIT_LOG_ENABLED=true
AUDIT_LOG_VIEWER_IDS=

# Database lokal Visitin
DB_HOST=localhost
DB_USER=root
DB_PASS=
DB_NAME=visitin_ao_native_local
DB_PORT=3306

# Database SIMPEG (pegawai)
SIMPEG_DB_HOST=localhost
SIMPEG_DB_USER=root
SIMPEG_DB_PASS=
SIMPEG_DB_NAME=simpeg
SIMPEG_DB_PORT=3306

# Cookie
COOKIE_NAME=sso_token
COOKIE_DOMAIN=
COOKIE_SECURE=false
COOKIE_SAMESITE=Lax
COOKIE_PATH=/
```

`AUDIT_LOG_VIEWER_IDS` dapat berisi beberapa ID pegawai yang dipisahkan koma. Pencatatan aktivitas berjalan hanya saat `APP_ENV=production`; waktu simpan dan tampil menggunakan WIB.

---

## API Endpoints

### Auth
| Method | Action | Deskripsi |
|--------|--------|-----------|
| POST | `login` | Autentikasi melalui SSO SIMPEG |
| GET | `whoami` | Profil user dari token |
| POST | `logout` | Clear cookie |

### Prospek (CRUD)
| Method | Action | Deskripsi |
|--------|--------|-----------|
| POST | `prospect_create` | Input prospek baru |
| GET | `prospect_list` | List + filter + pagination |
| GET | `prospect_detail` | Detail + follow_ups + histories + sla_logs |
| POST | `prospect_delegate` | Delegasi ke AO (superuser) |
| POST | `prospect_follow_up` | Input follow up |
| POST | `prospect_change_status` | Ubah ke FOLLOW_UP / SLA |
| POST | `prospect_close` | Closing (wajib rekening+nominal) |
| POST | `prospect_reject` | Reject (wajib alasan) |

### SLA Pipeline
| Method | Action | Deskripsi |
|--------|--------|-----------|
| POST | `prospect_sla_log` | Tambah tahap SLA |
| GET | `prospect_sla_pipeline` | List prospek status SLA |

### Report & Master
| Method | Action | Deskripsi |
|--------|--------|-----------|
| GET | `prospect_report` | Summary + closing period + harian + per type |
| GET | `master_kode_kantor` | List cabang + korwil |
| GET | `master_pegawai_ao` | List AO (untuk delegasi) |
| POST | `upload_foto` | Upload foto base64 |

### Filter Parameters (prospect_list)
| Param | Contoh | Keterangan |
|-------|--------|------------|
| `source` | ao / non_ao / all | Filter sumber input |
| `prospect_type` | KREDIT / TABUNGAN / ... | Jenis prospek |
| `status` | OPEN / SLA / CLOSING / ... | Status prospek |
| `korwil` | semarang / solo / ... | Filter korwil |
| `kode_kantor` | 001 / 002 / ... | Filter cabang spesifik |
| `date_from` | 2026-06-01 | Range tanggal input |
| `date_to` | 2026-06-30 | Range tanggal input |
| `closing_from` | 2026-05-01 | Range tanggal closing |
| `closing_to` | 2026-05-31 | Range tanggal closing |
| `search` | nama nasabah | Pencarian nama/HP |
| `page` | 1 | Halaman |
| `limit` | 25 | Per halaman |

---

## Autentikasi

Login menggunakan SSO SIMPEG. Kredensial dan token SSO hanya disimpan pada environment server; jangan memasukkan akun atau password ke repository. Fallback development dinonaktifkan secara default.

---

## Akses Berdasarkan Role

| Role | Prospek | Report | Cabang |
|------|---------|--------|--------|
| Developer | Semua | Semua | Semua |
| Pusat (Div. Pemasaran, Operasional, Direksi, Komisaris) | Lihat semua | Semua | Konsolidasi 000-028 |
| Pusat (Div. Remedial) | Lihat semua | Hanya remedial | Konsolidasi |
| Superuser Cabang (PE/PS) | Cabangnya saja | Cabangnya | Cabangnya saja |
| AO Kredit | Yang di-assign + input sendiri | Pipeline-nya | Cabangnya |
| AO Dana | Yang di-assign + input sendiri | Pipeline-nya | Cabangnya |
| AO Remedial | Yang di-assign + input sendiri | Pipeline-nya | Cabangnya |
| Staff (Non-AO) | Yang dia input saja | Tidak ada | Cabangnya |

---

## Responsive Breakpoints

| Device | Width | Layout |
|--------|-------|--------|
| Mobile | < 768px | Full-width, 2 col grid, bottom nav sticky |
| Tablet | 768-1023px | 768px centered, 3-4 col grid |
| Desktop | 1024px+ | 1200px centered + shadow, 4-5 col grid |

---

## Struktur Direktori

```
visitin-ao/
├── index.php                    # Page router (clean URL)
├── .htaccess                    # Rewrite rules
├── api/
│   ├── .env.example             # Template config 2 database
│   ├── index.php                # API front controller
│   ├── config/
│   │   ├── database.php         # Visitin local DB + SIMPEG connection
│   │   └── env.php              # .env loader
│   ├── controllers/
│   │   ├── AuthController.php   # Proxy autentikasi SSO + mapping role lokal
│   │   └── ProspectController.php # Full CRUD + filter + report
│   ├── routers/
│   │   └── prospect.php         # Prospect action routing
│   ├── middlewares/
│   │   └── AuthMiddleware.php   # Token extractor
│   └── helpers/
│       ├── response.php         # JSON response helper
│       ├── http.php             # cURL wrapper
│       └── cookie.php           # Cookie management
├── database/
│   ├── migration_dpk.sql        # CREATE TABLE + kode_kantor data
│   ├── dummy_data_dpk.sql       # Sample prospek + histories
│   └── query_simpeg_pegawai_aktif.sql  # Reference query SIMPEG
├── frontend/                    # Source React + konfigurasi Vite
│   └── dist/                    # Build lokal (gitignored)
└── uploads/                     # Foto prospek (gitignored)
```

---

## Alur E-Prospek

```
Input Prospek ──→ [AO?] ──Yes──→ Auto-delegasi ──→ Pipeline AO
      │                                                    │
      └──No──→ Menunggu Delegasi ──→ Superuser Delegasi ───┘
                                                           │
                                              ┌────────────┘
                                              ▼
                                    Follow Up (1..n kali)
                                              │
                              ┌────────────────┼────────────────┐
                              ▼                ▼                ▼
                         [Kredit?]         [Non-Kredit]      Reject
                              │                │
                              ▼                ▼
                            SLA            Closing
                         (Pipeline)           │
                              │               Done
                    ┌─────────┼─────────┐
                    ▼         ▼         ▼
               Verifikasi  Analisa   Komite
                    │         │         │
                    ▼         ▼         ▼
                Pencairan ──→ Closing (wajib rekening+nominal)
```

### SLA Pipeline (Kredit)
Saat prospek kredit masuk status SLA, otomatis menjadi pipeline AO Kredit dengan tracking:
- **Tahap**: Verifikasi → Survei → Analisa → Komite → Persetujuan → Akad → Pencairan
- **Durasi per tahap**: dihitung otomatis (hari)
- **Total durasi SLA**: dari masuk SLA sampai Closing/Reject

---

## Tech Stack

| Layer | Teknologi |
|-------|-----------|
| Backend | PHP 8.x Native (tanpa framework) |
| Database | MySQL via PDO (dual connection) |
| Frontend | React + Vite + shadcn/ui |
| Maps | Leaflet.js + OSM |
| Icons | Lucide |
| Camera | WebRTC (getUserMedia) |
| Wilayah | emsifa API (provinsi→kab→kec→desa) |

---

## Lisensi

Internal - BKK Jawa Tengah. Tidak untuk distribusi publik.
