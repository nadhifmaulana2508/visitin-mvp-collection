# Visitin AO

**Sistem E-Prospek, Kunjungan & Pengelolaan Nasabah untuk Account Officer**

Aplikasi web responsif (mobile + tablet + desktop) untuk mengelola prospek bisnis, kunjungan nasabah, mapping debitur, dan monitoring pipeline kredit.

> **Live URL**: `visitin-ao.bkkjateng.co.id`  
> **Branch kerja yang dituju**: `dev-responsif`
> Branch sudah tersedia. Worktree saat ini masih berada di `prospek` karena ada perubahan lokal yang belum diamankan dan Git menolak perpindahan agar tidak menimpa perubahan.

## Status Aktual (2026-09-07)

Fondasi FE reusable sudah tersedia di [`assets/README.md`](assets/README.md). Fokus pekerjaan saat ini adalah merapikan tampilan responsif dan memigrasikan page ke component tersebut sebelum membangun API tambahan.

| Area | Status aktual | Catatan |
|---|---|---|
| Component FE | Fondasi selesai | Toolbar, button, field, tabs, badge, state, pagination, API client, formatter, modal, filter, dan responsive data view tersedia. |
| E-Prospek | Berjalan | Flow inbox `OPEN`/`FOLLOW_UP`, lifecycle, delegasi, dan pipeline sudah dipisahkan; refactor component serta QA masih berjalan. |
| Pipeline Kredit | Berjalan | Entry point sudah mandiri; kontrak API dan QA tahap sampai closing perlu difinalkan. |
| Kunjungan, Mapping, Nominatif | Belum terintegrasi penuh | Beberapa page masih berisi dummy/legacy flow dan perlu endpoint dari database existing. |
| Autentikasi | Development fallback | SSO SIMPEG dan konfigurasi production belum final; dummy/local fallback masih ada. |
| Database | Visitin lokal | Data Visitin disimpan di `visitin_ao_native_local`; SIMPEG dibaca terpisah. Data Monbis akan dihubungkan melalui API. |

Rancangan produk dan kontrak API dicatat pada `docs/product/`.

---

## Status Pengembangan

| Modul | Status | Keterangan |
|-------|--------|------------|
| E-Prospek (FE+BE) | Berjalan | CRUD, filter, report, lifecycle, dan pipeline existing perlu QA/refactor |
| Auth | Development fallback | SSO SIMPEG belum final, dummy/local fallback masih tersedia |
| Responsive UI | Fondasi selesai | Component global tersedia, migrasi seluruh page belum selesai |
| Database | Visitin lokal | Schema aplikasi tersimpan terpisah dari Monbis; SIMPEG tetap sumber data pegawai |
| Kunjungan & Mapping | UI sebagian | Integrasi BE dan penggantian dummy belum selesai |
| SSO SIMPEG | Pending | Menunggu konfigurasi serta pengujian environment production |

---

## Quick Start

```bash
# 1. Clone
git clone https://github.com/nadhifmaulana2508/visitin-ao.git
cd visitin-ao

# 2. Setup environment
# Buat api/.env.local untuk kredensial lokal; api/.env.local diabaikan Git
# DB_NAME=visitin_ao_native_local, SIMPEG_DB_NAME tetap menunjuk database SIMPEG lokal

# 3. Buat database
php database/run_migration_dpk.php
php database/run_migration_visitin_audit_log.php

# 4. Jalankan
php -S localhost:8080
# Akses: http://localhost:8080/kunjungan-ao
```

> Migration membuat database lokal Visitin beserta tabel prospek. Data dari Monbis tidak disalin; integrasi Monbis dapat ditambahkan lewat API yang disediakan.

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
  ┌──────▼──────┐       ┌───────▼───────┐
  │  index.php  │       │  api/index.php │
  │  (Page      │       │  (API Router)  │
  │   Router)   │       │               │
  └──────┬──────┘       └───────┬───────┘
         │                       │
  ┌──────┴──────┐       ┌───────┴───────┐
  │  pages/     │       │  routers/     │
  │  views/     │       │  controllers/ │
  └─────────────┘       └───────┬───────┘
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
├── pages/
│   ├── login.php                # Login + demo accounts
│   ├── home.php                 # Dashboard role-based
│   ├── input-prospek.php        # Form + foto + geotagging + cabang
│   ├── daftar-prospek.php       # List + filter + report view
│   ├── prospek-detail.php       # Detail + SLA pipeline + actions
│   ├── mapping.php              # Mapping debitur (UI)
│   ├── nominatif.php            # Data nominatif (UI)
│   ├── history.php              # Riwayat kunjungan (UI)
│   ├── profile.php              # Profil pegawai (UI)
│   └── ...
├── views/
│   ├── header.php               # Responsive CSS + layout
│   ├── navbar.php               # Bottom nav role-based
│   └── script.php               # Global JS utilities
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
| Frontend | Bootstrap 5.3.2 + Custom CSS |
| Maps | Leaflet.js 1.9.4 + OSM |
| Icons | FontAwesome 6.4.2 |
| Camera | WebRTC (getUserMedia) |
| Wilayah | emsifa API (provinsi→kab→kec→desa) |

---

## Lisensi

Internal - BKK Jawa Tengah. Tidak untuk distribusi publik.
