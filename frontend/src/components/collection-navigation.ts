import { lineInfo } from '@/lib/demo-data'

export const collectionNavigationLabels = {
  dashboard: 'Ringkasan Hapus Buku',
  accountHandle: 'Account Handle',
  phList: lineInfo['hapus-buku'].label,
  phVisits: 'Rekap kunjungan PH',
  phReport: 'Laporan PH per KC',
  creditVisits: 'Rekap Kunjungan Kredit',
  phMappingProgress: 'Progres Mapping PH',
  auditLog: 'Audit Log',
  accessMatrix: 'Matrix Akses Menu',
  phClosingData: 'Data Hapus Buku',
} as const
