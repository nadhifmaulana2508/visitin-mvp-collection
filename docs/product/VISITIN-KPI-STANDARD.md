# Visitin KPI Standard

**Nama panggilan:** Visitin KPI Standard

**Komponen:** `VisitinKpis` dari `frontend/src/components/visitin-kpis.tsx`

Gunakan `VisitinKpis` untuk ringkasan angka di Visitin. Jumlah item, label, nilai, ikon, keterangan, dan indikator tren ditentukan oleh halaman pemakainya.

```tsx
import { VisitinKpis } from '@/components/visitin-kpis'

<VisitinKpis
  ariaLabel="Ringkasan prospek"
  items={[
    { id: 'found', label: 'Referal ditemukan', value: 6, icon: <UsersRound size={17} /> },
    { id: 'assigned', label: 'Sudah ada AO', value: 4, icon: <UserRound size={17} />, description: 'dari seluruh referal' },
  ]}
/>
```

`items` menerima nilai React sehingga halaman dapat menampilkan angka, status loading, atau format nilai lain. `trend` opsional untuk menampilkan perubahan periode; `description` opsional untuk keterangan di samping nilai. Jumlah kolom mengikuti jumlah item secara otomatis dan dapat ditetapkan melalui prop `columns`.

Untuk vibecoding atau instruksi ke AI, gunakan kalimat:

> Gunakan Visitin KPI Standard (`VisitinKpis`) untuk ringkasan KPI halaman ini. Isi item secara dinamis sesuai metrik dan pertahankan label, ikon, keterangan, serta tren yang dibutuhkan halaman.
