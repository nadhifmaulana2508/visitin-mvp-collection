# Visitin Table Standard

**Nama panggilan:** Visitin Table Standard

**Komponen:** `VisitinTable` dari `frontend/src/components/data-table.tsx`

Gunakan `VisitinTable` sebagai komponen standar untuk daftar data di Visitin. Komponen memakai TanStack Table dan TanStack Virtual, dengan tampilan standar desktop dan API untuk mengatur kolom, filter, sorting, toolbar, pagination, serta tampilan mobile.

## Cara memakai

```tsx
import { VisitinTable } from '@/components/data-table'

<VisitinTable
  columns={columns}
  data={items}
  ariaLabel="Daftar prospek"
  toolbar={toolbar}
  dateFilter={{ getDate: (item) => item.updated_at ?? item.created_at }}
  enableSorting
  enableFiltering
  clientPagination={{ initialPageSize: 10, pageSizeOptions: [10, 25, 50] }}
  renderMobileRow={(row) => <ProspectCard prospect={row.original} />}
/>
```

Atur prop sesuai kebutuhan halaman:

- Gunakan `ColumnDef` TanStack untuk kolom dinamis dan `cell` untuk format atau aksi khusus.
- Isi `toolbar` dengan search, rentang tanggal, filter halaman, atau aksi yang relevan. Toolbar halaman bisa berbeda, tetapi tetap berada di dalam bingkai tabel.
- Untuk tabel yang punya kolom tanggal relevan, isi `dateFilter.getDate` dengan tanggal yang dipakai. Preset default adalah **bulan ini** (tanggal 1 sampai hari ini); tersedia Semua tanggal, Hari ini, Minggu ini, 30 hari, Tahun ini, dan Custom. Gunakan `value` dan `onChange` bila halaman juga perlu memakai rentang tersebut untuk KPI atau ringkasan.
- Pilih `clientPagination` untuk data yang sudah dimuat di browser; gunakan `pagination` untuk pagination server.
- Aktifkan `enableSorting` dan `enableFiltering` jika kolom mendukungnya. Di mobile, kontrolnya tersedia melalui panel **Filter & urutkan**.
- Sediakan `renderMobileRow` untuk menyusun kartu yang mengutamakan informasi penting di layar ponsel.
- Aktifkan `virtualization` untuk daftar client-side yang besar.

Untuk tugas vibecoding atau instruksi ke AI, gunakan kalimat:

> Gunakan Visitin Table Standard (`VisitinTable`) untuk daftar ini. Pertahankan kebutuhan kolom, toolbar, filter, sorting, pagination, dan tampilan mobile halaman tersebut. Jika ada kolom tanggal, gunakan `dateFilter` dan biarkan default-nya Bulan ini.

Jangan membuat tabel baru dengan markup terpisah jika `VisitinTable` dapat memenuhi kebutuhan halaman. Tabel berbentuk matrix atau grid input yang memerlukan interaksi khusus dapat tetap memakai komponen tabel khusus.
