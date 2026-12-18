import { useEffect, useMemo, useState } from 'react'
import { Clipboard, ClipboardCheck, FileText, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/page-header'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency } from '@/lib/collection-ph-api'
import { loadPhVisits, type PhVisit, type PhVisitListResponse } from '@/lib/collection-ph-visit-api'
import type { PhOfficeOption } from '@/lib/collection-ph-api'

type RequestState = 'loading' | 'ready' | 'error'

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function previousDate(date: string) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() - 1)
  return value.toISOString().slice(0, 10)
}

function formatReportDate(date: string) {
  if (!date) return '—'
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

function amount(value: string | null | undefined) {
  return formatPhCurrency(value ?? null)
}

function countVisits(visits: PhVisit[]) {
  const byPic = new Map<string, { name: string; visits: number; accounts: Set<string>; promises: number; photos: number }>()
  for (const visit of visits) {
    const current = byPic.get(visit.employeeId) || { name: visit.author || 'Nama tidak tersedia', visits: 0, accounts: new Set<string>(), promises: 0, photos: 0 }
    current.visits += 1
    current.accounts.add(visit.account)
    current.promises += Number(visit.promiseAmount || 0) || 0
    current.photos += Number(visit.hasPhoto)
    byPic.set(visit.employeeId, current)
  }
  return [...byPic.values()].sort((a, b) => a.name.localeCompare(b.name, 'id'))
}

function uniqueDebtors(visits: PhVisit[]) {
  const byAccount = new Map<string, PhVisit[]>()
  for (const visit of visits) byAccount.set(visit.account, [...(byAccount.get(visit.account) || []), visit])
  return [...byAccount.values()].map((entries) => entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0])
    .sort((a, b) => a.debtorName.localeCompare(b.debtorName, 'id'))
}

function createReport(data: PhVisitListResponse, office: PhOfficeOption, date: string, editor: string) {
  const visits = data.items
  const pics = countVisits(visits)
  const debtors = uniqueDebtors(visits)
  const visitedBalance = new Map<string, string | null>()
  for (const visit of visits) if (!visitedBalance.has(visit.account) || visit.createdAt > (visitedBalance.get(`${visit.account}:date`) || '')) {
    visitedBalance.set(visit.account, visit.phBalance)
    visitedBalance.set(`${visit.account}:date`, visit.createdAt)
  }
  const totalPromise = visits.reduce((sum, visit) => sum + (Number(visit.promiseAmount || 0) || 0), 0)
  const actualRecovery = data.summary.total_amount_call
  const lines = [
    'LAPORAN MONITORING PENANGANAN KREDIT HAPUS BUKU (PH)',
    '',
    'A. IDENTITAS MONITORING',
    `Kantor Wilayah: ${office.korwil_label || office.korwil || '—'}`,
    `Kantor Cabang yang Dimonitor: ${office.nama_kantor} (${office.kode_kantor})`,
    `Hari / Tanggal Monitoring: ${formatReportDate(date)}`,
    `Petugas Monitoring Kantor Pusat: ${editor || '........................................'}`,
    'Bidang / Unit Kerja Petugas Monitoring: ........................................',
    'Sumber Data Monitoring: Aplikasi Visitin',
    `Periode Data yang Dievaluasi: ${formatReportDate(date)}`,
    '',
    'B. RINGKASAN TARGET DAN REALISASI KINERJA CABANG',
    `Jumlah PIC yang mencatat kunjungan: ${pics.length} orang`,
    'Target kunjungan lapangan per PIC: Minimal 5 kunjungan (sesuai template; sesuaikan bila target cabang berbeda)',
    `Realisasi kunjungan lapangan: ${visits.length} kunjungan`,
    `Debitur unik yang ditindaklanjuti: ${data.summary.debtor_count} debitur`,
    `Total penerimaan PH (Amount Call sampai tanggal laporan): ${amount(actualRecovery)}${data.amount_call.available ? '' : ' — data Amount Call belum tersedia'}`,
    `Total komitmen pembayaran yang dicatat: ${amount(String(totalPromise))}`,
    'Catatan: Nominal komitmen merupakan janji bayar, bukan penerimaan aktual.',
    '',
    'C. DAFTAR PIC PENAGIHAN DAN REALISASI AKTIVITAS',
    ...(pics.length ? pics.map((pic, index) => `${index + 1}. ${pic.name} — ${pic.visits} kunjungan; ${pic.accounts.size} debitur; ${pic.photos} kunjungan dengan foto; komitmen ${amount(String(pic.promises))}`) : ['Belum ada kunjungan yang tercatat pada tanggal ini.']),
    '',
    'D. KONDISI DEBITUR YANG DIKUNJUNGI',
    'Klasifikasi kemampuan membayar dan kondisi usaha belum dicatat sebagai data terstruktur di Visitin. Lengkapi berdasarkan konfirmasi cabang:',
    'Mampu dan bersedia membayar: ........ debitur | Estimasi saldo PH: Rp ........ | Catatan: ........',
    'Mampu tetapi belum bersedia membayar: ........ debitur | Estimasi saldo PH: Rp ........ | Catatan: ........',
    'Usaha masih berjalan / memiliki sumber penghasilan: ........ debitur | Catatan: ........',
    'Usaha menurun / tidak berjalan: ........ debitur | Catatan: ........',
    'Tidak kooperatif / menghindar: ........ debitur | Catatan: ........',
    'Tidak ditemukan / pindah alamat: ........ debitur | Catatan: ........',
    'Meninggal dunia / kondisi khusus / lainnya: ........ debitur | Catatan: ........',
    '',
    'Daftar hasil kunjungan yang tercatat di Visitin:',
    ...(debtors.length ? debtors.map((visit, index) => {
      const address = [visit.village, visit.district, visit.regency].filter(Boolean).join(', ')
      return `${index + 1}. ${visit.debtorName} (${visit.account}) — ${visit.actionCode}${visit.actionType ? ` / ${visit.actionType}` : ''}; saldo PH ${amount(visit.phBalance)}; ${visit.author}${address ? `; ${address}` : ''}${visit.note ? `; catatan: ${visit.note.replace(/\s+/g, ' ').trim()}` : ''}`
    }) : ['Belum ada debitur yang dikunjungi.']),
    '',
    'E. UPAYA YANG TELAH DILAKUKAN PIC UNTUK MENINGKATKAN PENDAPATAN PH',
    ...(visits.length ? visits.map((visit, index) => `${index + 1}. ${visit.debtorName} — ${visit.actionType || visit.actionCode}; lokasi: ${visit.location || '—'}; ditemui: ${visit.personMet || '—'}${visit.note ? `; hasil/catatan: ${visit.note.replace(/\s+/g, ' ').trim()}` : ''}${visit.promiseAmount ? `; komitmen: ${amount(visit.promiseAmount)} pada ${visit.promiseDate || 'tanggal belum diisi'}` : ''}`) : ['Belum ada upaya kunjungan yang tercatat.']),
    '',
    'F. HASIL PEMULIHAN DAN VALIDASI PENERIMAAN',
    `Jumlah debitur yang dikunjungi: ${data.summary.debtor_count} debitur`,
    `Total penerimaan PH (Amount Call kumulatif sampai tanggal laporan): ${amount(actualRecovery)}`,
    `Total nilai komitmen pembayaran: ${amount(String(totalPromise))}`,
    'Rincian penerimaan (nama debitur, nominal, tanggal, bukti transaksi): Periksa Amount Call dan bukti transaksi pada sistem.',
    `Status verifikasi penerimaan oleh Kantor Pusat: ${data.amount_call.available ? 'Perlu dicocokkan dengan bukti transaksi yang sah' : 'Belum tervalidasi — data Amount Call belum tersedia'}`,
    '',
    'G. EVALUASI PETUGAS MONITORING KANTOR PUSAT',
    'Kecukupan jumlah PIC dan pembagian wilayah kerja: ................................................................',
    'Pencapaian target kunjungan dan produktivitas PIC: ................................................................',
    'Kualitas hasil kunjungan dan tindak lanjut: ................................................................',
    'Kesesuaian dokumentasi kunjungan pada aplikasi Visitin: ................................................................',
    'Efektivitas upaya peningkatan penerimaan PH: ................................................................',
    'Kendala utama yang dihadapi cabang: ................................................................',
    '',
    'H. REKOMENDASI PETUGAS MONITORING KANTOR PUSAT',
    '1. ................................................................ (Prioritas: Tinggi / Sedang / Rendah)',
    '2. ................................................................ (Prioritas: Tinggi / Sedang / Rendah)',
    '3. ................................................................ (Prioritas: Tinggi / Sedang / Rendah)',
    '',
    'I. KESIMPULAN MONITORING',
    `Berdasarkan monitoring tanggal ${formatReportDate(date)} pada ${office.nama_kantor} (${office.kode_kantor}), tercatat ${visits.length} kunjungan terhadap ${data.summary.debtor_count} debitur oleh ${pics.length} PIC. Amount Call sampai tanggal laporan sebesar ${amount(actualRecovery)}${data.amount_call.available ? '' : ' (data belum tersedia/tervalidasi)'}. Total komitmen pembayaran yang dicatat sebesar ${amount(String(totalPromise))}. Lengkapi evaluasi, kondisi debitur, dan rekomendasi berdasarkan konfirmasi cabang serta validasi bukti transaksi.`,
    '',
    `Disusun oleh: ${editor || '........................................'}                 Diketahui / Ditindaklanjuti: ........................................`,
    'Tanggal: ........................................                                      Tanggal: ........................................',
  ]
  return lines.join('\n')
}

export function CollectionPhReportPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [date, setDate] = useState(todayInJakarta)
  const [officeCode, setOfficeCode] = useState(appContext?.user?.officeCode || '')
  const [offices, setOffices] = useState<PhOfficeOption[]>([])
  const [data, setData] = useState<PhVisitListResponse | null>(null)
  const [state, setState] = useState<RequestState>('loading')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [copied, setCopied] = useState(false)
  const [refresh, setRequestRefresh] = useState(0)
  const selectedOffice = offices.find((office) => office.kode_kantor === officeCode)
  const requestKey = useMemo(() => `${date}|${officeCode}`, [date, officeCode])

  useEffect(() => {
    const controller = new AbortController()
    const [actualDate, selectedCode] = requestKey.split('|')
    setState('loading')
    setError('')
    setData(null)
    const params = new URLSearchParams({
      created: previousDate(actualDate), actual_date: actualDate,
      page: '1', per_page: '100', writeoff_year: 'all', payment_status: 'all',
      visit_status: 'all', promise_action: 'all', visit_frequency: 'all',
    })
    if (selectedCode) params.set('kode_kantor', selectedCode)

    async function load() {
      try {
        let response = await loadPhVisits(basePath, new URLSearchParams(params), controller.signal)
        setOffices(response.offices)
        if (selectedCode && response.pagination.total_pages > 1) {
          const pages = await Promise.all(Array.from({ length: response.pagination.total_pages - 1 }, (_, index) => {
            const nextParams = new URLSearchParams(params)
            nextParams.set('page', String(index + 2))
            return loadPhVisits(basePath, nextParams, controller.signal)
          }))
          response = { ...response, items: [...response.items, ...pages.flatMap((page) => page.items)] }
        }
        if (!controller.signal.aborted) {
          setData(response)
          setState('ready')
        }
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Laporan PH gagal dimuat.')
          setState('error')
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [basePath, requestKey, refresh])

  const generatedDraft = useMemo(() => {
    if (!data || !selectedOffice || !officeCode) return ''
    return createReport(data, selectedOffice, date, appContext?.user?.name || '')
  }, [data, date, officeCode, selectedOffice])

  useEffect(() => setDraft(generatedDraft), [generatedDraft])

  async function copyReport() {
    if (!draft.trim()) return
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
      toast.success('Laporan berhasil disalin. Siap ditempel ke pesan atau laporan.')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Laporan tidak dapat disalin. Pilih teks pada kotak laporan lalu salin.')
    }
  }

  return <div className="page-stack ph-report-page">
    <PageHeader
      eyebrow={<div className="overline">Hapus Buku · Monitoring</div>}
      title="Laporan PH per KC"
      description="Susun informasi monitoring mengikuti template laporan PH, lalu salin langsung untuk ditempel ke pesan atau laporan."
      actions={<Button type="button" variant="outline" onClick={() => { setDate(todayInJakarta()); setOfficeCode(appContext?.user?.officeCode || '') }}><RefreshCw size={15} /> Atur ulang</Button>}
    />

    <section className="ph-report-filters" aria-label="Pilihan laporan">
      <div className="form-field"><Label htmlFor="ph-report-date">Tanggal monitoring</Label><Input id="ph-report-date" type="date" value={date} onChange={(event) => setDate(event.target.value || todayInJakarta())} /></div>
      <div className="form-field"><Label htmlFor="ph-report-office">Kantor cabang (KC)</Label><select id="ph-report-office" className="ph-report-select" value={officeCode} onChange={(event) => setOfficeCode(event.target.value)}><option value="">Pilih KC yang akan dilaporkan</option>{offices.map((office) => <option key={office.kode_kantor} value={office.kode_kantor}>{office.nama_kantor} · {office.kode_kantor}</option>)}</select></div>
      {selectedOffice && <div className="ph-report-selected-office"><span>Wilayah</span><strong>{selectedOffice.korwil_label || selectedOffice.korwil || '—'}</strong></div>}
    </section>

    {state === 'loading' && <div className="ph-report-state" role="status">Menyiapkan informasi laporan…</div>}
    {state === 'error' && <div className="ph-report-state error" role="alert">{error}<Button variant="outline" onClick={() => setRequestRefresh((value) => value + 1)}>Coba lagi</Button></div>}
    {state === 'ready' && !officeCode && <div className="ph-report-state"><FileText size={19} /><strong>Pilih satu KC untuk membuat laporannya.</strong><span>Data kunjungan akan ditampilkan khusus untuk kantor dan tanggal yang dipilih.</span></div>}
    {state === 'ready' && officeCode && data && <section className="ph-report-editor-card">
      <div className="ph-report-editor-heading"><div><h2>{selectedOffice?.nama_kantor || 'Kantor Cabang'} · {formatReportDate(date)}</h2><p>Informasi laporan mengikuti bagian A–I pada template PH. Teks di bawah bisa disunting sebelum disalin.</p></div><Button type="button" onClick={() => void copyReport()} disabled={!draft.trim()}>{copied ? <ClipboardCheck size={16} /> : <Clipboard size={16} />}{copied ? 'Tersalin' : 'Salin laporan'}</Button></div>
      {!data.amount_call.available && <div className="ph-report-notice">{data.amount_call.message || 'Data Amount Call belum tersedia; bagian penerimaan perlu divalidasi.'}</div>}
      <textarea className="ph-report-textarea" aria-label="Draf laporan PH yang bisa disunting dan disalin" value={draft} onChange={(event) => setDraft(event.target.value)} spellCheck={false} />
      <div className="ph-report-footnote">Draf ini hanya ditampilkan di Visitin. Tidak membuat dokumen atau file. Penerimaan PH perlu dicocokkan dengan bukti transaksi; isian kondisi debitur dan evaluasi dilengkapi berdasarkan konfirmasi KC.</div>
    </section>}
  </div>
}
