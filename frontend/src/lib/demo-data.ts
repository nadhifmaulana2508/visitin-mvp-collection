export type CollectionLine = 'hapus-buku' | 'be' | 'fe' | 'sc'

export type Debtor = {
  id: string
  line: CollectionLine
  account: string
  name: string
  branch: string
  balance: number
  daysPastDue: number
  status: 'Perlu tindak lanjut' | 'Janji bayar' | 'Dalam pemantauan' | 'Selesai'
  owner: string
  nextAction: string
  lastActivity: string
  product: string
}

export type CollectionActivity = {
  id: string
  debtorId: string
  date: string
  type: string
  result: string
  note: string
  promiseAmount?: number
  promiseDate?: string
  author: string
  actionCode?: string
  visitLocation?: string
  personMet?: string
  latitude?: number
  longitude?: number
  photoName?: string
}

export const lineInfo: Record<CollectionLine, { label: string; short: string; description: string; overdue: string }> = {
  'hapus-buku': {
    label: 'Hapus Buku',
    short: 'PH',
    description: 'Portofolio hapus buku',
    overdue: 'Portofolio PH',
  },
  be: {
    label: 'BE · 180+ hari',
    short: 'BE',
    description: 'Prioritas remedial dengan tunggakan 180 hari atau lebih',
    overdue: '180+ hari',
  },
  fe: {
    label: 'FE · >30 hari',
    short: 'FE',
    description: 'Debitur dengan tunggakan lebih dari 30 hari',
    overdue: '>30 hari',
  },
  sc: {
    label: 'SC · 0–30 hari',
    short: 'SC',
    description: 'Peringatan awal untuk tunggakan 0 sampai 30 hari',
    overdue: '0–30 hari',
  },
}

export const lineOrder: CollectionLine[] = ['hapus-buku', 'be', 'fe', 'sc']

export const demoDebtors: Debtor[] = [
  { id: 'DEMO-001', line: 'hapus-buku', account: 'REK-DEMO-001', name: 'Debitur Contoh 001', branch: 'Cabang Contoh Kota', balance: 42800000, daysPastDue: 720, status: 'Perlu tindak lanjut', owner: 'AO Contoh PH', nextAction: 'Verifikasi alamat', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-002', line: 'hapus-buku', account: 'REK-DEMO-002', name: 'Debitur Contoh 002', branch: 'Cabang Contoh Barat', balance: 17650000, daysPastDue: 540, status: 'Janji bayar', owner: 'AO Contoh PH', nextAction: 'Pantau janji bayar', lastActivity: '11 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-003', line: 'hapus-buku', account: 'REK-DEMO-003', name: 'Debitur Contoh 003', branch: 'Cabang Contoh Timur', balance: 9250000, daysPastDue: 1030, status: 'Dalam pemantauan', owner: 'AO Contoh PH', nextAction: 'Tinjau dokumen', lastActivity: '09 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-004', line: 'hapus-buku', account: 'REK-DEMO-004', name: 'Debitur Contoh 004', branch: 'Cabang Contoh Kota', balance: 31200000, daysPastDue: 850, status: 'Perlu tindak lanjut', owner: 'AO Contoh PH', nextAction: 'Jadwalkan kunjungan', lastActivity: '08 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-005', line: 'hapus-buku', account: 'REK-DEMO-005', name: 'Debitur Contoh 005', branch: 'Cabang Contoh Selatan', balance: 6900000, daysPastDue: 660, status: 'Selesai', owner: 'AO Contoh PH', nextAction: '—', lastActivity: '05 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-006', line: 'be', account: 'REK-DEMO-006', name: 'Debitur Contoh 006', branch: 'Cabang Contoh Kota', balance: 58750000, daysPastDue: 246, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Kunjungan lapangan', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-007', line: 'be', account: 'REK-DEMO-007', name: 'Debitur Contoh 007', branch: 'Cabang Contoh Barat', balance: 32900000, daysPastDue: 212, status: 'Janji bayar', owner: 'AO Remedial Contoh', nextAction: 'Tindak lanjut janji', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-008', line: 'be', account: 'REK-DEMO-008', name: 'Debitur Contoh 008', branch: 'Cabang Contoh Utara', balance: 14750000, daysPastDue: 365, status: 'Dalam pemantauan', owner: 'AO Remedial Contoh', nextAction: 'Koordinasi internal', lastActivity: '10 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-009', line: 'be', account: 'REK-DEMO-009', name: 'Debitur Contoh 009', branch: 'Cabang Contoh Timur', balance: 23800000, daysPastDue: 190, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Hubungi debitur', lastActivity: '09 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-010', line: 'be', account: 'REK-DEMO-010', name: 'Debitur Contoh 010', branch: 'Cabang Contoh Selatan', balance: 41200000, daysPastDue: 184, status: 'Janji bayar', owner: 'AO Remedial Contoh', nextAction: 'Konfirmasi pembayaran', lastActivity: '08 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-011', line: 'fe', account: 'REK-DEMO-011', name: 'Debitur Contoh 011', branch: 'Cabang Contoh Kota', balance: 16450000, daysPastDue: 74, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Telepon pengingat', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-012', line: 'fe', account: 'REK-DEMO-012', name: 'Debitur Contoh 012', branch: 'Cabang Contoh Barat', balance: 21700000, daysPastDue: 126, status: 'Janji bayar', owner: 'AO Remedial Contoh', nextAction: 'Pantau janji bayar', lastActivity: '11 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-013', line: 'fe', account: 'REK-DEMO-013', name: 'Debitur Contoh 013', branch: 'Cabang Contoh Timur', balance: 8100000, daysPastDue: 42, status: 'Dalam pemantauan', owner: 'AO Remedial Contoh', nextAction: 'Tinjau perkembangan', lastActivity: '10 Des 2026', product: 'Kredit Contoh' },
  { id: 'FE-DEMO-006', line: 'fe', account: 'REK-DEMO-006', name: 'Debitur Contoh 006', branch: 'Cabang Contoh Kota', balance: 58750000, daysPastDue: 246, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Kunjungan lapangan', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-015', line: 'fe', account: 'REK-DEMO-015', name: 'Debitur Contoh 015', branch: 'Cabang Contoh Selatan', balance: 12600000, daysPastDue: 33, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Telepon pengingat', lastActivity: '07 Des 2026', product: 'Kredit Contoh' },
  { id: 'FE-DEMO-007', line: 'fe', account: 'REK-DEMO-007', name: 'Debitur Contoh 007', branch: 'Cabang Contoh Barat', balance: 32900000, daysPastDue: 212, status: 'Janji bayar', owner: 'AO Remedial Contoh', nextAction: 'Tindak lanjut janji', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'FE-DEMO-008', line: 'fe', account: 'REK-DEMO-008', name: 'Debitur Contoh 008', branch: 'Cabang Contoh Utara', balance: 14750000, daysPastDue: 365, status: 'Dalam pemantauan', owner: 'AO Remedial Contoh', nextAction: 'Koordinasi internal', lastActivity: '10 Des 2026', product: 'Kredit Contoh' },
  { id: 'FE-DEMO-009', line: 'fe', account: 'REK-DEMO-009', name: 'Debitur Contoh 009', branch: 'Cabang Contoh Timur', balance: 23800000, daysPastDue: 190, status: 'Perlu tindak lanjut', owner: 'AO Remedial Contoh', nextAction: 'Hubungi debitur', lastActivity: '09 Des 2026', product: 'Kredit Contoh' },
  { id: 'FE-DEMO-010', line: 'fe', account: 'REK-DEMO-010', name: 'Debitur Contoh 010', branch: 'Cabang Contoh Selatan', balance: 41200000, daysPastDue: 184, status: 'Janji bayar', owner: 'AO Remedial Contoh', nextAction: 'Konfirmasi pembayaran', lastActivity: '08 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-016', line: 'sc', account: 'REK-DEMO-016', name: 'Debitur Contoh 016', branch: 'Cabang Contoh Kota', balance: 12800000, daysPastDue: 4, status: 'Perlu tindak lanjut', owner: 'AO Kredit Contoh', nextAction: 'Pengingat pembayaran', lastActivity: '12 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-017', line: 'sc', account: 'REK-DEMO-017', name: 'Debitur Contoh 017', branch: 'Cabang Contoh Barat', balance: 23400000, daysPastDue: 14, status: 'Janji bayar', owner: 'AO Kredit Contoh', nextAction: 'Pantau pembayaran', lastActivity: '11 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-018', line: 'sc', account: 'REK-DEMO-018', name: 'Debitur Contoh 018', branch: 'Cabang Contoh Timur', balance: 7850000, daysPastDue: 0, status: 'Dalam pemantauan', owner: 'AO Kredit Contoh', nextAction: 'Pengingat awal', lastActivity: '10 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-019', line: 'sc', account: 'REK-DEMO-019', name: 'Debitur Contoh 019', branch: 'Cabang Contoh Utara', balance: 19200000, daysPastDue: 28, status: 'Perlu tindak lanjut', owner: 'AO Kredit Contoh', nextAction: 'Hubungi debitur', lastActivity: '09 Des 2026', product: 'Kredit Contoh' },
  { id: 'DEMO-020', line: 'sc', account: 'REK-DEMO-020', name: 'Debitur Contoh 020', branch: 'Cabang Contoh Selatan', balance: 10400000, daysPastDue: 20, status: 'Selesai', owner: 'AO Kredit Contoh', nextAction: '—', lastActivity: '08 Des 2026', product: 'Kredit Contoh' },
]

export const demoActivities: CollectionActivity[] = [
  { id: 'ACT-DEMO-01', debtorId: 'DEMO-006', date: '2026-12-12T09:30:00', type: 'Kunjungan', result: 'Bertemu debitur', note: 'Contoh catatan tindak lanjut. Data ini hanya untuk pratinjau UI.', author: 'AO Remedial Contoh', actionCode: 'PTP', visitLocation: 'Rumah', personMet: 'Debitur', promiseAmount: 1500000, promiseDate: '2026-12-20' },
  { id: 'ACT-DEMO-02', debtorId: 'DEMO-007', date: '2026-12-12T08:15:00', type: 'Telepon', result: 'Janji bayar', note: 'Contoh janji bayar untuk memperlihatkan tampilan riwayat.', promiseAmount: 1500000, promiseDate: '2026-12-20', author: 'AO Remedial Contoh' },
  { id: 'ACT-DEMO-03', debtorId: 'DEMO-016', date: '2026-12-11T15:00:00', type: 'Telepon', result: 'Terhubung', note: 'Contoh pengingat pembayaran.', author: 'AO Kredit Contoh' },
  { id: 'ACT-DEMO-04', debtorId: 'DEMO-001', date: '2026-12-10T10:00:00', type: 'Kunjungan', result: 'Debitur tidak ditemui', note: 'Contoh hasil kunjungan lapangan.', author: 'AO Contoh PH', actionCode: 'RKS', visitLocation: 'Rumah', personMet: 'Tidak Ada' },
]

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
}

export function formatDate(value: string) {
  const date = new Date(value)
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

export function formatDateTime(value: string) {
  const date = new Date(value)
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
}
