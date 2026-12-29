import { useEffect, useMemo, useState } from 'react'
import { Clipboard, ClipboardCheck, Download, FileText, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, loadPhList, type PhDebtor, type PhOfficeOption } from '@/lib/collection-ph-api'
import { loadPhVisits, type PhVisit, type PhVisitListResponse } from '@/lib/collection-ph-visit-api'
import { loadPhMappingProgress, type PhMappingProgressItem } from '@/lib/collection-ph-mapping-api'
import { handleTableArrowKey } from '@/lib/table-keyboard-navigation'

type ReportState = 'loading' | 'ready' | 'error'
type ReportData = { visits: PhVisit[]; visitSummary: PhVisitListResponse['summary']; paid: PhDebtor[]; paymentReady: boolean; paymentSummary: { total_accounts: number; total_amount_call: string | null } | null; paymentMessage: string | null; mapped: PhMappingProgressItem[]; activePicIds: string[] | null }
type ReportSection = { id: string; title: string; text: string }
function ReportSectionContent({ section }: { section: ReportSection }) {
  const lines = section.text.split('\n')
  const groups: Array<{ rows: string[][]; prose?: string }> = []
  for (const line of lines) {
    if (line.includes('\t')) {
      const previous = groups.at(-1)
      if (previous && !previous.prose) previous.rows.push(line.split('\t'))
      else groups.push({ rows: [line.split('\t')] })
    } else if (line.trim()) groups.push({ rows: [], prose: line })
  }
  return <div className="ph-report-content">{groups.map((group, index) => {
    if (group.prose !== undefined) return <p className="ph-report-prose" key={`p-${index}`}>{group.prose}</p>
    const hasTemplateHeader = ['b', 'c', 'd', 'e', 'g', 'h', 'j'].includes(section.id) && index === 0
    const rows = group.rows
    const columns = Math.max(...rows.map((row) => row.length))
    const headings = hasTemplateHeader ? rows[0] : columns === 2 ? ['Informasi', 'Rincian'] : Array.from({ length: columns }, (_, i) => `Kolom ${i + 1}`)
    const body = hasTemplateHeader ? rows.slice(1) : rows
    return <div className="table-keyboard-scroll ph-report-table-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" key={`t-${index}`} role="region" aria-label="Tabel laporan. Gunakan tombol panah untuk menggeser isi tabel." tabIndex={0} onKeyDown={handleTableArrowKey}><table className="ph-report-table"><thead><tr>{headings.map((cell, i) => <th key={i}>{cell}</th>)}</tr></thead><tbody>{body.map((row, ri) => <tr key={ri}>{Array.from({ length: columns }, (_, ci) => <td key={ci}>{(row[ci] || '').split(/[\n\u2028]/).map((part, pi) => <span className="ph-report-cell-line" key={pi}>{part || '\u00a0'}</span>)}</td>)}</tr>)}</tbody></table></div>
  })}</div>
}
const defaultClosingDate = '2026-11-30'
const todayJakarta = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
const addDays = (date: string, delta: number) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10) }
const count = (value: number) => new Intl.NumberFormat('id-ID').format(value)
const money = (value: string | number | null | undefined) => formatPhCurrency(value == null ? null : String(value))
const clean = (value: string | null | undefined) => (value || '').replace(/\s+/g, ' ').trim()
const dateLabel = (value: string) => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
const dateOnlyLabel = (value: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
const commonParams = (closing: string, actual: string, office?: string) => { const p = new URLSearchParams({ created: closing, actual_date: actual, range_start: actual, page: '1', per_page: '100' }); if (office) p.set('kode_kantor', office); return p }
function phCoordinatorForOffice(office: PhOfficeOption) {
  const region = clean(office.korwil_label || office.korwil).toLocaleLowerCase('id-ID')
  if (region.includes('solo')) return 'Noviyawan Deniyantoro, SH.'
  if (region.includes('semarang')) return 'Akhmat Mustofa, SE., MM.'
  if (region.includes('pekalongan')) return 'Nasrudin Muttaqin Hidayat, S.Kom.'
  if (region.includes('banyumas')) return 'Muhtar Sugianto, Spd. MM.'
  return ''
}

async function allVisits(base: string, params: URLSearchParams, signal: AbortSignal) {
  const first = await loadPhVisits(base, new URLSearchParams(params), signal)
  const rest = await Promise.all(Array.from({ length: first.pagination.total_pages - 1 }, (_, i) => { const p = new URLSearchParams(params); p.set('page', String(i + 2)); return loadPhVisits(base, p, signal) }))
  return { ...first, items: [...first.items, ...rest.flatMap((x) => x.items)] }
}
async function allPaid(base: string, closing: string, actual: string, office: string, signal: AbortSignal) {
  const params = commonParams(closing, actual, office)
  for (const [key, value] of Object.entries({ writeoff_year: 'all', payment_status: 'paid', pic_status: 'all', visit_status: 'all', visit_frequency: 'all', promise_action: 'all' })) params.set(key, value)
  const first = await loadPhList(base, new URLSearchParams(params), signal)
  const ready = first.amount_call.available && first.filters.payment_status === 'paid'
  const rest = ready ? await Promise.all(Array.from({ length: first.pagination.total_pages - 1 }, (_, i) => { const p = new URLSearchParams(params); p.set('page', String(i + 2)); return loadPhList(base, p, signal) })) : []
  return { paid: ready ? [...first.items, ...rest.flatMap((x) => x.items)] : [], ready, summary: ready && first.summary ? { total_accounts: first.summary.total_accounts, total_amount_call: first.summary.total_amount_call || null } : null, message: first.amount_call.message }
}
async function allMapped(base: string, closing: string, actual: string, office: string, signal: AbortSignal) {
  const params = commonParams(closing, actual, office); params.set('include_office_summary', '0')
  const first = await loadPhMappingProgress(base, new URLSearchParams(params), signal)
  const rest = await Promise.all(Array.from({ length: first.pagination.total_pages - 1 }, (_, i) => { const p = new URLSearchParams(params); p.set('page', String(i + 2)); return loadPhMappingProgress(base, p, signal) }))
  return [...first.items, ...rest.flatMap((x) => x.items)]
}
function promisesFor(visits: PhVisit[]) {
  const unique = new Map<string, PhVisit>()
  for (const visit of [...visits].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (visit.promiseAmount && visit.promiseDate) unique.set(visit.account, visit)
  return [...unique.values()].sort((a, b) => (a.promiseDate || '').localeCompare(b.promiseDate || ''))
}
function buildSections(data: ReportData, office: PhOfficeOption, actual: string): ReportSection[] {
  const { visits, paid, mapped } = data
  const promises = promisesFor(visits)
  const paidMap = new Map(paid.map((x) => [x.nomor_rekening, x]))
  const visitsByPic = new Map<string, PhVisit[]>()
  for (const visit of visits) visitsByPic.set(visit.employeeId, [...(visitsByPic.get(visit.employeeId) || []), visit])
  const paidByPic = new Map<string, PhDebtor[]>()
  for (const debtor of paid) { const id = debtor.pic_employee_id || 'unmapped'; paidByPic.set(id, [...(paidByPic.get(id) || []), debtor]) }
  const employeeIds = new Set([...mapped.map((x) => x.employee_id), ...visits.map((x) => x.employeeId), ...[...paidByPic.keys()].filter((id) => id !== 'unmapped')])
  const mappedName = new Map(mapped.map((x) => [x.employee_id, x.employee_name]))
  const visitName = new Map(visits.map((x) => [x.employeeId, x.author]))
  const pics = [...employeeIds].map((id) => {
    const rows = visitsByPic.get(id) || []; const receipts = paidByPic.get(id) || []
    const productive = new Set(rows.filter((v) => Number(v.promiseAmount) > 0 && v.promiseDate).map((v) => v.id))
    const lastVisit = new Map<string, PhVisit>()
    for (const visit of [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) lastVisit.set(visit.account, visit)
    for (const account of paidMap.keys()) { const visit = lastVisit.get(account); if (visit) productive.add(visit.id) }
    return { id, name: mappedName.get(id) || visitName.get(id) || id, rows, productive: productive.size, debtors: new Set(rows.map((v) => v.account)).size, receipts, receiptAmount: receipts.reduce((n, d) => n + (Number(d.amount_call || 0) || 0), 0) }
  }).sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const visitors = pics.filter((p) => p.rows.length > 0).length
  const target = data.activePicIds?.length ?? null
  const activeLabel = target == null ? '—' : count(target)
  const percent = target ? Math.round(visitors / target * 100) : null
  const picCoverage = target === null
    ? `${count(visitors)} PIC tercatat; jumlah PIC bermapping tidak tersedia`
    : target === 0
      ? `${count(visitors)} PIC tercatat; tidak ada PIC aktif yang memiliki mapping rekening PH`
      : `${count(visitors)} dari ${activeLabel} PIC (${percent}%) tercatat; ${count(Math.max(target - visitors, 0))} belum tercatat berkunjung pada tanggal ini`
  const totalPaid = data.paymentSummary?.total_amount_call || '0'
  const paidCount = data.paymentSummary?.total_accounts || 0
  const promiseTotal = promises.reduce((n, v) => n + (Number(v.promiseAmount || 0) || 0), 0)
  const nearest = promises.find((v) => (v.promiseDate || '') >= actual)
  const paymentDetails = data.paymentReady
    ? paid.length
      ? paid.map((debtor) => {
          const lastPayment = debtor.last_payment
          const paymentDate = lastPayment?.transaction_date ? dateLabel(lastPayment.transaction_date.slice(0, 10)) : 'tanggal belum tersedia'
          const lastPaymentText = lastPayment ? `transaksi terakhir ${money(lastPayment.amount)} pada ${paymentDate}` : paymentDate
          return `${debtor.nama_nasabah || debtor.nomor_rekening}: Amount Call ${money(debtor.amount_call)}; ${lastPaymentText}; bukti transaksi: `
        }).join('; ')
      : 'Tidak ada penerimaan tercatat pada tanggal ini.'
    : ''
  const uniqueVisits = (rows: PhVisit[]) => [...new Map(rows.map((visit) => [visit.id, visit])).values()]
  const visitCodeSummary = (rows: PhVisit[]) => {
    const byCode = new Map<string, number>()
    for (const visit of uniqueVisits(rows)) {
      const code = visit.actionCode.trim() || 'Tanpa kode'
      byCode.set(code, (byCode.get(code) || 0) + 1)
    }
    return [...byCode.entries()].sort(([a], [b]) => a.localeCompare(b, 'id')).map(([code, total]) => `${code} ${count(total)}`).join(', ')
  }
  const detailsNarrative = (rows: PhVisit[], activity: string, emptyText: string) => {
    const distinctRows = uniqueVisits(rows)
    if (!distinctRows.length) return emptyText
    const debtorCount = new Set(distinctRows.map((visit) => visit.account)).size
    return `Tercatat ${count(distinctRows.length)} ${activity} kepada ${count(debtorCount)} debitur. Kode hasil: ${visitCodeSummary(distinctRows)}.`
  }
  const communicationVisits = visits.filter((visit) => visit.actionType.toLowerCase() === 'telepon' || /\b(telepon|telp|whatsapp|wa|pesan|sms|menghubungi|hubungi)\b/i.test(visit.note))
  const communicationNarrative = detailsNarrative(communicationVisits, 'komunikasi lanjutan', `Belum ada catatan telepon atau komunikasi lanjutan pada ${dateLabel(actual)}.`)
  const negotiationVisits = visits.filter((visit) => ['PTP', 'PET', 'PPK', 'LNS', 'RES'].includes(visit.actionCode.toUpperCase()) || (Number(visit.promiseAmount) > 0 && Boolean(visit.promiseDate)))
  const promiseNarrative = promises.length
    ? `${count(promises.length)} debitur mencatat janji pembayaran dengan nominal dan tanggal; total nominal yang tercatat ${money(String(promiseTotal))}. `
    : ''
  const negotiationText = negotiationVisits.length
    ? `${count(new Set(negotiationVisits.map((visit) => visit.account)).size)} debitur memiliki catatan negosiasi atau komitmen pembayaran.${promiseNarrative}Kode hasil: ${visitCodeSummary(negotiationVisits)}.`
    : `Belum ada catatan negosiasi atau komitmen pembayaran pada ${dateLabel(actual)}.`
  const assetVisits = visits.filter((visit) => ['JJA', 'JJJ'].includes(visit.actionCode.toUpperCase()) || /\b(aset|jaminan|agunan|sumber pembayaran|sumber penghasilan|hasil usaha)\b/i.test(visit.note))
  const assetNarrative = detailsNarrative(assetVisits, 'upaya identifikasi aset atau sumber pembayaran', `Belum ada catatan kode JJA/JJJ atau uraian aset/sumber pembayaran pada ${dateLabel(actual)}.`)
  const relatedVisits = visits.filter((visit) => {
    const person = visit.personMet.trim().toLocaleLowerCase('id-ID')
    return (person !== '' && person !== 'debitur' && person !== 'tidak ada') || /\b(keluarga|kerabat|famili|anak|istri|suami|pasangan|penjamin|pemilik agunan|tetangga)\b/i.test(visit.note)
  })
  const relatedNarrative = detailsNarrative(relatedVisits, 'catatan pertemuan atau tindak lanjut dengan pihak selain debitur', `Belum ada catatan orang ditemui selain debitur atau keterangan pihak terkait pada ${dateLabel(actual)}.`)
  const otherNarrative = detailsNarrative(visits.filter((visit) => visit.actionType.toLowerCase() === 'lainnya'), 'upaya lain', `Belum ada upaya lain yang tercatat pada ${dateLabel(actual)}.`)
  const directVisitNarrative = detailsNarrative(visits.filter((visit) => visit.actionType.toLowerCase() === 'kunjungan'), 'kunjungan langsung', `Belum ada catatan kunjungan langsung pada ${dateLabel(actual)}.`)
  const reportPeriod = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${actual}T00:00:00Z`))
  const A = [`Kantor Wilayah\t${office.korwil_label || office.korwil || '—'}`, `Kantor Cabang yang Dimonitor\t${office.nama_kantor} (${office.kode_kantor})`, `Hari / Tanggal Monitoring\t${dateLabel(actual)}`, `Nama Petugas Monitoring Kantor Pusat\t${appContext?.user?.name || '—'}`, `Bidang / Unit Kerja Petugas Monitoring\t${appContext?.user?.unit || appContext?.user?.jobPosition || '—'}`, 'Sumber Data Monitoring\tAplikasi Visitin', `Periode data yang dievaluasi\t${reportPeriod}`].join('\n')
  const reachedVisitTarget = data.activePicIds === null
    ? pics.filter((pic) => pic.rows.length >= 5).length
    : data.activePicIds.filter((id) => (visitsByPic.get(id)?.length || 0) >= 5).length
  const B = ['Indikator\tTarget Harian Cabang\tRealisasi\tCapaian / Keterangan', `Jumlah PIC penagihan aktif\t${activeLabel} PIC memiliki mapping rekening PH\t${count(visitors)} PIC mencatat kunjungan\t${picCoverage}`, `Target kunjungan lapangan per PIC\tMinimal 5 kunjungan\t${count(visits.length)} kunjungan oleh ${count(visitors)} PIC\t${target == null ? `${count(reachedVisitTarget)} PIC mencapai minimal 5 kunjungan` : `${count(reachedVisitTarget)} dari ${activeLabel} PIC bermapping mencapai minimal 5 kunjungan`}`, `Total penerimaan PH aktual\tSesuai potensi cabang\t${count(paidCount)} debitur\t${money(totalPaid)} Amount Call pada ${dateLabel(actual)}`, `Total komitmen pembayaran\tDicatat terpisah dari penerimaan\t${count(promises.length)} debitur\t${money(String(promiseTotal))}${nearest ? `; janji terdekat ${dateLabel(nearest.promiseDate || actual)}` : ''}`].join('\n')
  const unmappedAmount = (paidByPic.get('unmapped') || []).reduce((n, d) => n + (Number(d.amount_call || 0) || 0), 0)
  const C = ['No.\tNama PIC Lapangan\tRealisasi Kunjungan\tKunjungan Produktif\tDebitur Ditindaklanjuti\tPenerimaan PH (Rp)\tKeterangan', ...pics.map((p, i) => {
    const receipt = data.paymentReady && p.receiptAmount > 0
    const hasPhoneFollowUp = p.rows.some((visit) => visit.actionType.toLowerCase() === 'telepon' || /\b(telepon|telp|whatsapp|wa|pesan|sms|menghubungi|hubungi)\b/i.test(visit.note))
    const remark = receipt
      ? `Penerimaan tercatat ${money(String(p.receiptAmount))}`
      : p.rows.length
        ? `Aktivitas hasil kunjungan${hasPhoneFollowUp ? ' dan follow up telepon' : ''}`
        : 'Belum ada aktivitas tercatat'
    return `${i + 1}\t${p.name}\t${count(p.rows.length)}\t${count(p.productive)}\t${count(p.debtors)}\t${receipt ? `${money(String(p.receiptAmount))}${p.receipts.length ? ` (${count(p.receipts.length)} debitur)` : ''}` : '—'}\t${remark}`
  }), ...(paidByPic.get('unmapped')?.length ? [`—\tBelum dipetakan ke PIC\t—\t—\t—\t${data.paymentReady && unmappedAmount > 0 ? money(String(unmappedAmount)) : '—'}\tPenerimaan dari rekening tanpa mapping PIC`] : [])].join('\n')
  const conditionRows = [
    { label: 'Mampu dan bersedia membayar', codes: ['PPK', 'LNS'], explicit: true },
    { label: 'Mampu tetapi belum bersedia membayar', codes: ['PTP', 'PET', 'JJA', 'JJJ'], explicit: true },
    { label: 'Usaha masih berjalan / memiliki sumber penghasilan', codes: [], explicit: false },
    { label: 'Usaha menurun / tidak berjalan', codes: [], explicit: false },
    { label: 'Tidak kooperatif / menghindar', codes: ['PBD'], explicit: true },
    { label: 'Tidak ditemukan / pindah alamat', codes: ['RKS', 'ARA', 'PHD', 'SKP'], explicit: true },
    { label: 'Meninggal dunia', codes: ['ALM'], explicit: true },
    { label: 'Tidak memiliki kemampuan bayar / kondisi khusus', codes: ['KSS', 'BCN', 'SKT', 'CRA'], explicit: true },
    { label: 'Lainnya', codes: ['RES', 'HPR', 'FRD'], explicit: true },
  ]
  const conditionByCode = new Map(conditionRows.flatMap((row) => row.codes.map((code) => [code, row.label] as const)))
  const latestVisitByAccount = new Map<string, PhVisit>()
  for (const visit of [...visits].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) latestVisitByAccount.set(visit.account, visit)
  const conditionAccounts = new Map<string, PhVisit[]>()
  for (const visit of latestVisitByAccount.values()) {
    const category = data.paymentReady && Number(visit.amountCall || 0) > 0
      ? conditionRows[0].label
      : conditionByCode.get(visit.actionCode.toUpperCase()) || conditionRows[8].label
    conditionAccounts.set(category, [...(conditionAccounts.get(category) || []), visit])
  }
  const D = [
    'Kondisi Debitur\tJumlah Debitur\tEstimasi Saldo PH (Rp)\tCatatan / Contoh Debitur',
    ...conditionRows.map((row) => {
      if (!row.explicit) return `${row.label}\t\t\t`
      const accounts = conditionAccounts.get(row.label) || []
      const balances = accounts.map((visit) => Number(visit.phBalance)).filter((value) => Number.isFinite(value))
      const balanceTotal = balances.reduce((total, value) => total + value, 0)
      const balanceText = balances.length ? money(String(balanceTotal)) : '—'
      const examples = accounts.map((visit) => `• ${visit.debtorName} (${visit.actionCode})`).join('\u2028') || '—'
      return `${row.label}\t${count(accounts.length)}\t${balanceText}\t${examples}`
    }),
  ].join('\n')
  const E = ['Jenis Upaya\tUraian Pelaksanaan oleh PIC Lapangan dan Hasil yang Diperoleh', `Penagihan langsung / kunjungan\t${directVisitNarrative}`, `Telepon, pesan, dan komunikasi lanjutan\t${communicationNarrative}`, `Negosiasi dan kesepakatan pembayaran\t${negotiationText}`, `Identifikasi aset / sumber pembayaran\t${assetNarrative}`, `Pelibatan keluarga, penjamin, atau pihak terkait (jika relevan)\t${relatedNarrative}`, `Upaya lain untuk mempercepat recovery\t${otherNarrative}`].join('\n')
  const nextPromises = promises.map((v) => v.promiseDate).filter((v): v is string => Boolean(v && v >= actual)).sort()
  const F = [`Jumlah debitur yang melakukan pembayaran hari ini\t${data.paymentReady ? `${count(paidCount)} debitur` : ''}`, `Total penerimaan PH aktual\t${data.paymentReady ? money(totalPaid) : ''}`, `Rincian penerimaan (nama debitur, nominal, tanggal, bukti transaksi)\t${paymentDetails}`, `Jumlah debitur yang memberikan komitmen pembayaran\t${count(promises.length)} debitur${promises.length ? ` (${promises.map((v) => v.debtorName).join(', ')})` : ''}`, `Total nilai komitmen pembayaran\t${money(String(promiseTotal))}`, `Tanggal realisasi komitmen terdekat\t${nextPromises.length ? dateLabel(nextPromises[0]) : '—'}`, 'Status verifikasi penerimaan oleh Kantor Pusat\t☐ Sesuai data sistem  ☐ Perlu konfirmasi  ☐ Belum tervalidasi', 'Catatan\tKomitmen atau janji bayar bukan merupakan penerimaan aktual. Penerimaan PH hanya dicatat sebagai recovery setelah dana diterima dan dapat diverifikasi melalui sistem atau bukti transaksi yang sah.'].join('\n')
  const latestVisits = [...latestVisitByAccount.values()]
  const uniqueVisitedCount = latestVisits.length
  const productiveVisitCount = pics.reduce((total, pic) => total + pic.productive, 0)
  const reachedRatio = target ? reachedVisitTarget / target : null
  const belowTargetPicIds = data.activePicIds?.filter((id) => (visitsByPic.get(id)?.length || 0) < 5) || []
  const visitDistricts = [...new Set(visits.map((visit) => clean(visit.district)).filter(Boolean))]
  const visitRegencies = [...new Set(visits.map((visit) => clean(visit.regency)).filter(Boolean))]
  const areaSummary = visits.length
    ? visitDistricts.length || visitRegencies.length
      ? `Alamat kunjungan tersebar di ${count(visitDistricts.length)} kecamatan dan ${count(visitRegencies.length)} kabupaten/kota yang tercatat.`
      : 'Informasi kecamatan/kabupaten tidak tercatat pada alamat kunjungan.'
    : 'Belum ada sebaran wilayah kunjungan yang dapat diringkas.'
  const picEvaluation = target === null
    ? `${count(visitors)} PIC mencatat kunjungan; jumlah PIC aktif bermapping tidak tersedia. ${areaSummary} Data pembagian wilayah resmi per PIC tidak tersedia, sehingga kecukupan penugasannya belum dapat dinilai.`
    : `${count(visitors)} dari ${activeLabel} PIC bermapping (${target ? `${Math.round(visitors / target * 100)}%` : '—'}) mencatat kunjungan; ${count(Math.max(target - visitors, 0))} belum tercatat. ${areaSummary} Data pembagian wilayah resmi per PIC tidak tersedia, sehingga kecukupan penugasannya belum dapat dinilai.`
  const productivityEvaluation = target === null
    ? `${count(visits.length)} kunjungan tercatat oleh ${count(visitors)} PIC; ${count(reachedVisitTarget)} PIC tercatat mencapai minimal 5 kunjungan. Capaian terhadap seluruh PIC bermapping belum dapat dihitung.`
    : target === 0
      ? `${count(visits.length)} kunjungan tercatat, tetapi tidak ada PIC aktif bermapping sebagai dasar target harian.`
      : `${count(visits.length)} kunjungan tercatat dari target cabang ${count(target * 5)} kunjungan (${activeLabel} PIC × 5); ${count(reachedVisitTarget)} PIC mencapai target dan ${count(belowTargetPicIds.length)} belum mencapai target.`
  const qualityEvaluation = `${count(uniqueVisitedCount)} debitur unik ditindaklanjuti melalui ${count(visits.length)} kunjungan; ${count(productiveVisitCount)} kunjungan memenuhi kriteria hasil terukur berupa pembayaran aktual atau janji dengan nominal dan tanggal. ${count(promises.length)} debitur memiliki komitmen tercatat${data.paymentReady ? ` dan ${count(paidCount)} debitur memiliki Amount Call` : '; Amount Call belum tersedia untuk diverifikasi'}.`
  const photoCount = visits.filter((visit) => visit.hasPhoto).length
  const missingPhotoCount = visits.length - photoCount
  const photoEvaluation = visits.length
    ? `${count(photoCount)} dari ${count(visits.length)} kunjungan (${Math.round(photoCount / visits.length * 100)}%) memiliki foto; ${count(missingPhotoCount)} kunjungan belum memiliki foto pada catatan Visitin.`
    : 'Belum ada kunjungan pada tanggal ini, sehingga dokumentasi foto belum dapat dinilai.'
  const daysUntil = (date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${actual}T00:00:00Z`)) / 86_400_000)
  const overduePromises = promises.filter((promise) => daysUntil(promise.promiseDate || actual) < 0)
  const dueTodayPromises = promises.filter((promise) => daysUntil(promise.promiseDate || actual) === 0)
  const upcomingPromises = promises.filter((promise) => { const days = daysUntil(promise.promiseDate || actual); return days > 0 && days <= 3 })
  const recoveryEvaluation = `${data.paymentReady ? `${count(paidCount)} debitur memiliki Amount Call dengan total ${money(totalPaid)}.` : 'Data Amount Call belum tersedia, sehingga penerimaan aktual belum dapat dievaluasi.'} ${count(promises.length)} debitur memiliki komitmen ${money(String(promiseTotal))}; komitmen bukan penerimaan aktual. ${count(overduePromises.length)} komitmen terlewat, ${count(dueTodayPromises.length)} jatuh tempo hari ini, dan ${count(upcomingPromises.length)} jatuh tempo dalam 3 hari.`
  const obstacleGroups = [
    { label: 'tidak ditemukan/alamat perlu diverifikasi', codes: ['RKS', 'ARA', 'PHD', 'SKP'] },
    { label: 'tidak kooperatif/menghindar', codes: ['PBD'] },
    { label: 'kondisi khusus', codes: ['KSS', 'BCN', 'SKT', 'CRA'] },
  ].map((group) => ({ ...group, rows: latestVisits.filter((visit) => group.codes.includes(visit.actionCode.toUpperCase())) })).filter((group) => group.rows.length)
  const obstacleNoteRows = latestVisits.filter((visit) => /\b(kendala|terkendala|menolak|tidak kooperatif|tidak bisa|usaha tutup|alamat salah|rumah kosong|pindah|tidak ditemukan|sulit dihubungi)\b/i.test(visit.note))
  const obstacleDetails = [...new Set([
    ...obstacleGroups.flatMap((group) => group.rows.map((visit) => `${visit.debtorName} (${visit.actionCode})`)),
    ...obstacleNoteRows.map((visit) => `${visit.debtorName} (${visit.actionCode})`),
  ])].slice(0, 8)
  const obstacleEvaluation = obstacleGroups.length || obstacleNoteRows.length
    ? `${obstacleGroups.length ? `Catatan kode Visitin memuat ${obstacleGroups.map((group) => `${count(group.rows.length)} debitur ${group.label}`).join('; ')}. ` : ''}${obstacleNoteRows.length ? `${count(obstacleNoteRows.length)} catatan menyebut kendala atau hambatan. ` : ''}Rincian:\u2028${obstacleDetails.map((detail) => `• ${detail}`).join('\u2028')}`
    : 'Belum ada kode hasil kunjungan yang menandai debitur tidak ditemukan, tidak kooperatif, atau berkondisi khusus.'
  const G = ['Aspek yang Dievaluasi\tHasil Evaluasi / Analisis Petugas Monitoring', `Kecukupan jumlah PIC dan pembagian wilayah kerja\t${picEvaluation}`, `Pencapaian target kunjungan dan produktivitas PIC\t${productivityEvaluation}`, `Kualitas hasil kunjungan dan tindak lanjut\t${qualityEvaluation}`, `Kesesuaian dokumentasi kunjungan pada aplikasi Visitin\t${photoEvaluation}`, `Efektivitas upaya peningkatan penerimaan PH\t${recoveryEvaluation}`, `Kendala utama yang dihadapi cabang\t${obstacleEvaluation}`].join('\n')
  type Recommendation = { text: string; priority: 'Tinggi' | 'Sedang' | 'Rendah'; order: number }
  const recommendations: Recommendation[] = []
  const promiseFollowUps = [...overduePromises, ...dueTodayPromises, ...upcomingPromises]
  if (promiseFollowUps.length) {
    const followUpAmount = promiseFollowUps.reduce((total, promise) => total + (Number(promise.promiseAmount || 0) || 0), 0)
    const dueSummary = [
      overduePromises.length ? `${count(overduePromises.length)} terlewat` : '',
      dueTodayPromises.length ? `${count(dueTodayPromises.length)} jatuh tempo hari ini` : '',
      upcomingPromises.length ? `${count(upcomingPromises.length)} jatuh tempo dalam 3 hari` : '',
    ].filter(Boolean).join(', ')
    const urgent = overduePromises.length > 0 || dueTodayPromises.length > 0
    recommendations.push({ text: `PIC agar mengonfirmasi realisasi ${count(promiseFollowUps.length)} komitmen pembayaran (${dueSummary}), dengan total nominal ${money(String(followUpAmount))}.`, priority: urgent ? 'Tinggi' : 'Sedang', order: 1 })
  }
  if (target !== null && target > 0 && belowTargetPicIds.length) {
    const severity = reachedRatio !== null && (reachedRatio < 0.5 || visits.length === 0) ? 'Tinggi' : 'Sedang'
    recommendations.push({ text: `Tingkatkan aktivitas ${count(belowTargetPicIds.length)} PIC yang belum mencapai target minimal 5 kunjungan. Konfirmasi juga pembagian wilayah kerja karena datanya belum tercatat pada rekap.`, priority: severity, order: 2 })
  } else {
    recommendations.push({ text: 'Konfirmasi dan dokumentasikan pembagian wilayah kerja per PIC agar kecukupan sebaran penugasan dapat dievaluasi.', priority: 'Rendah', order: 2 })
  }
  const debtorFollowUpRows = latestVisits.filter((visit) => ['RKS', 'ARA', 'PHD', 'SKP', 'PBD', 'KSS', 'BCN', 'SKT', 'CRA', 'ALM'].includes(visit.actionCode.toUpperCase()) || /\b(kendala|terkendala|menolak|tidak kooperatif|tidak bisa|usaha tutup|alamat salah|rumah kosong|pindah|tidak ditemukan|sulit dihubungi)\b/i.test(visit.note))
  if (debtorFollowUpRows.length) {
    const debtorCount = new Set(debtorFollowUpRows.map((visit) => visit.account)).size
    recommendations.push({ text: `Jadwalkan tindak lanjut untuk ${count(debtorCount)} debitur dan verifikasi alamat/status. Kode hasil: ${visitCodeSummary(debtorFollowUpRows)}.`, priority: 'Sedang', order: 3 })
  }
  const recordIssues: string[] = []
  if (missingPhotoCount > 0) recordIssues.push(`${count(missingPhotoCount)} kunjungan belum memiliki foto`)
  if (!data.paymentReady) recordIssues.push('data Amount Call perlu dikonfirmasi')
  if ((paidByPic.get('unmapped') || []).length) recordIssues.push(`${count(paidByPic.get('unmapped')?.length || 0)} rekening penerimaan belum terpetakan ke PIC`)
  if (data.paymentReady && paidCount > 0) recordIssues.push('bukti transaksi dan verifikasi Kantor Pusat perlu dilengkapi')
  if (recordIssues.length) {
    const documentationPriority = visits.length > 0 && missingPhotoCount / visits.length > 0.5 ? 'Tinggi' : 'Sedang'
    recommendations.push({ text: `Lengkapi dan validasi data laporan: ${recordIssues.join('; ')}.`, priority: documentationPriority, order: 4 })
  }
  const priorityRank = { Tinggi: 3, Sedang: 2, Rendah: 1 }
  const selectedRecommendations = recommendations.sort((a, b) => priorityRank[b.priority] - priorityRank[a.priority] || a.order - b.order).slice(0, 4)
  const H = ['No.\tRekomendasi / Instruksi Tindak Lanjut\tPrioritas', ...selectedRecommendations.map((item, index) => `${index + 1}\t${item.text}\t${item.priority === 'Tinggi' ? '☒ Tinggi  ☐ Sedang  ☐ Rendah' : item.priority === 'Sedang' ? '☐ Tinggi  ☒ Sedang  ☐ Rendah' : '☐ Tinggi  ☐ Sedang  ☒ Rendah'}`), ...Array.from({ length: Math.max(0, 4 - selectedRecommendations.length) }, (_, index) => `${selectedRecommendations.length + index + 1}\t\t`)].join('\n')
  const targetConclusion = target === null
    ? 'Jumlah PIC aktif bermapping belum tersedia sehingga capaian target belum dapat dinilai.'
    : target === 0
      ? 'Tidak ada PIC aktif bermapping sebagai dasar target harian.'
      : visits.length === 0
        ? `Belum ada kunjungan tercatat; ${count(target)} PIC belum mencapai target minimal lima kunjungan.`
        : reachedVisitTarget === target
          ? `Seluruh ${count(target)} PIC mencapai target minimal lima kunjungan.`
          : reachedVisitTarget === 0
            ? `Belum ada PIC yang mencapai target minimal lima kunjungan (${count(target)} PIC).`
            : `${count(reachedVisitTarget)} dari ${activeLabel} PIC mencapai target; ${count(belowTargetPicIds.length)} PIC belum mencapai minimal lima kunjungan.`
  const conclusionPic = `Tercatat ${count(visits.length)} kunjungan oleh ${count(visitors)} PIC, dengan ${count(productiveVisitCount)} kunjungan produktif. ${targetConclusion}`
  const paymentConclusion = !data.paymentReady
    ? 'Penerimaan aktual belum dapat dipastikan karena data Amount Call tidak tersedia.'
    : paidCount === 0
      ? 'Belum ada penerimaan aktual yang tercatat.'
      : `Penerimaan aktual ${money(totalPaid)} dari ${count(paidCount)} debitur.`
  const promiseConclusion = promises.length
    ? `Komitmen ${money(String(promiseTotal))} dari ${count(promises.length)} debitur, dicatat terpisah dari penerimaan.`
    : 'Belum ada komitmen pembayaran yang tercatat.'
  const dueConclusion = overduePromises.length || dueTodayPromises.length
    ? ` ${count(overduePromises.length + dueTodayPromises.length)} komitmen terlewat atau jatuh tempo hari ini.`
    : upcomingPromises.length
      ? ` ${count(upcomingPromises.length)} komitmen jatuh tempo dalam tiga hari ke depan.`
      : ''
  const conclusionRecovery = `${paymentConclusion} ${promiseConclusion}${dueConclusion}`
  const conclusionFollowUps: string[] = []
  if (missingPhotoCount > 0) conclusionFollowUps.push(`${count(missingPhotoCount)} kunjungan belum memiliki foto`)
  if (obstacleGroups.length || obstacleNoteRows.length) conclusionFollowUps.push('terdapat kendala kondisi debitur')
  if ((paidByPic.get('unmapped') || []).length) conclusionFollowUps.push('sebagian penerimaan belum terpetakan ke PIC')
  const conclusionFollowUp = conclusionFollowUps.length
    ? `Catatan monitoring: ${conclusionFollowUps.join('; ')}.`
    : visits.length
      ? productiveVisitCount === visits.length
        ? 'Dokumentasi tercatat dan seluruh kunjungan menghasilkan tindak lanjut terukur.'
        : productiveVisitCount > 0
          ? `${count(productiveVisitCount)} kunjungan menghasilkan tindak lanjut terukur; hasil kunjungan lainnya perlu dipantau.`
          : 'Belum ada kunjungan dengan tindak lanjut terukur; hasilnya perlu dipantau.'
      : 'Belum ada kunjungan sebagai dasar penilaian dokumentasi dan kendala debitur.'
  const I = [
    `Berdasarkan hasil monitoring harian terhadap ${office.nama_kantor} pada ${dateLabel(actual)}, diperoleh kesimpulan sebagai berikut:`,
    conclusionPic,
    conclusionRecovery,
    conclusionFollowUp,
  ].join('\n\n')
  const J = ['Peran\tNama\tTanggal', `Disusun oleh – Petugas Monitoring Kantor Pusat\t${clean(appContext?.user?.name)}\t${dateOnlyLabel(actual)}`, `Diketahui / Ditindaklanjuti – Koordinator\t${phCoordinatorForOffice(office)}\tTanggal: ........................`].join('\n')
  return [{ id: 'a', title: 'A. Identitas Monitoring', text: A }, { id: 'b', title: 'B. Target dan Realisasi Cabang', text: B }, { id: 'c', title: 'C. PIC dan Realisasi Aktivitas', text: C }, { id: 'd', title: 'D. Kondisi Debitur yang Dikunjungi', text: D }, { id: 'e', title: 'E. Upaya Peningkatan Pendapatan PH', text: E }, { id: 'f', title: 'F. Pemulihan dan Validasi Penerimaan', text: F }, { id: 'g', title: 'G. Evaluasi Monitoring', text: G }, { id: 'h', title: 'H. Rekomendasi Tindak Lanjut', text: H }, { id: 'i', title: 'I. Kesimpulan Monitoring', text: I }, { id: 'j', title: 'Pengesahan Laporan', text: J }]
}

export function CollectionPhReportPage() {
  const base = (appContext?.basePath || '').replace(/\/$/, '')
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const [closing, setClosing] = useState(query.get('created') || defaultClosingDate)
  const [actual, setActual] = useState(query.get('actual_date') || todayJakarta())
  const [officeCode, setOfficeCode] = useState(query.get('kode_kantor') || '')
  const [offices, setOffices] = useState<PhOfficeOption[]>([])
  const [data, setData] = useState<ReportData | null>(null)
  const [state, setState] = useState<ReportState>('loading')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const [exporting, setExporting] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const selectedOffice = offices.find((x) => x.kode_kantor === officeCode)
  useEffect(() => {
    const controller = new AbortController(); setState('loading'); setError(''); setData(null)
    async function load() {
      try {
        const bootstrap = commonParams(closing, actual); bootstrap.set('lightweight', '1')
        const initial = await loadPhVisits(base, bootstrap, controller.signal)
        if (controller.signal.aborted) return
        setOffices(initial.offices)
        if (!officeCode) { setState('ready'); return }
        const office = initial.offices.find((x) => x.kode_kantor === officeCode)
        if (!office) { setError('KC tidak ada dalam cakupan akun atau snapshot PH yang dipilih.'); setState('error'); return }
        const [visits, paidResult, mapped] = await Promise.all([
          allVisits(base, commonParams(closing, actual, officeCode), controller.signal),
          allPaid(base, closing, actual, officeCode, controller.signal),
          allMapped(base, closing, actual, officeCode, controller.signal),
        ])
        if (controller.signal.aborted) return
        setOffices(visits.offices)
        setData({ visits: visits.items, visitSummary: visits.summary, paid: paidResult.paid, paymentReady: paidResult.ready, paymentSummary: paidResult.summary, paymentMessage: paidResult.message, mapped, activePicIds: mapped.filter((employee) => employee.assigned_accounts > 0).map((employee) => employee.employee_id) })
        setState('ready')
      } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; setError(e instanceof Error ? e.message : 'Rekap gagal dimuat.'); setState('error') }
    }
    void load(); return () => controller.abort()
  }, [base, closing, actual, officeCode, refresh])
  const sections = useMemo(() => data && selectedOffice ? buildSections(data, selectedOffice, actual) : [], [data, selectedOffice, actual])
  const allText = useMemo(() => sections.map((s) => `${s.title}\n${s.text}`).join('\n\n'), [sections])
  async function copy(text: string, key: string) { try { await navigator.clipboard.writeText(text); setCopied(key); toast.success(key === 'all' ? 'Seluruh rekap disalin.' : 'Bagian rekap disalin.'); window.setTimeout(() => setCopied(''), 1600) } catch { toast.error('Clipboard tidak dapat diakses. Blok teks lalu salin secara manual.') } }
  async function exportWord() {
    if (!selectedOffice || !data) return
    const byId = new Map(sections.map((section) => [section.id, section]))
    const sectionRows = (id: string) => (byId.get(id)?.text || '').split('\n').map((line) => line.split('\t'))
    const cells: Array<{ table: number; row: number; column: number; text: string }> = []
    const rowCounts: Record<number, number> = {}
    const addRows = (sectionId: string, table: number, maxDataRows: number, hasHeader = true) => {
      const rows = sectionRows(sectionId)
      const dataRows = hasHeader ? rows.slice(1) : rows
      if (dataRows.length > maxDataRows) rowCounts[table] = dataRows.length
      dataRows.forEach((row, rowIndex) => row.forEach((rawText, column) => {
      const text = (table === 7 && column === 2 && !row[1]?.trim() ? '☐ Tinggi  ☐ Sedang  ☐ Rendah' : rawText.trim() === '—' ? '' : rawText).replaceAll('\u2028', '\n')
        cells.push({ table, row: rowIndex + 1, column, text })
      }))
    }
    try {
      const identityRows = sectionRows('a')
      if (identityRows.length > 7) rowCounts[0] = identityRows.length
      identityRows.forEach((row, rowIndex) => {
        const text = (row[1] || '').trim() === '—' ? '' : row[1] || ''
        cells.push({ table: 0, row: rowIndex + 1, column: 1, text: rowIndex === 5 ? '☒ Aplikasi Visitin  ☐ Konfirmasi langsung' : text })
      })
      addRows('b', 1, 4)
      addRows('c', 2, 8)
      addRows('d', 3, 9)
      addRows('e', 4, 6)
      sectionRows('f').slice(0, 6).forEach((row, rowIndex) => row.forEach((text, column) => cells.push({ table: 5, row: rowIndex + 1, column, text })))
      addRows('g', 6, 6)
      addRows('h', 7, 4)
      const signatories = sectionRows('j')
      const monitoringOfficer = signatories[1]?.[1]?.trim() || ''
      const monitoringDate = signatories[1]?.[2]?.trim() || ''
      const coordinator = signatories[2]?.[1]?.trim() || ''
      if (monitoringOfficer) cells.push({ table: 8, row: 1, column: 0, text: `\n\n\n(${monitoringOfficer})\nTanggal: ${monitoringDate}` })
      if (coordinator) cells.push({ table: 8, row: 1, column: 1, text: `\n\n\n(${coordinator})\nTanggal: ........................` })
      const conclusion = (byId.get('i')?.text || '').split('\n\n')
      const officeAndDate = `Berdasarkan hasil monitoring harian terhadap Kantor Cabang ${selectedOffice.nama_kantor} tanggal ${dateLabel(actual)}, diperoleh kesimpulan sebagai berikut:`
      const paragraphs = [
        { index: 23, text: officeAndDate },
        { index: 24, text: conclusion[1] || '' },
        { index: 25, text: conclusion[2] || '' },
        { index: 26, text: conclusion[3] || '' },
      ]
      const filename = `Laporan_PH_${selectedOffice.kode_kantor}_${actual.replaceAll('-', '')}`
      setExporting(true)
      const response = await fetch(`${base}/index.php?url=api/index&action=collection_ph_report_docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cells, paragraphs, row_counts: rowCounts, filename }),
      })
      if (!response.ok) {
        const problem = await response.json().catch(() => null)
        throw new Error(problem?.message || 'Template Word gagal dibuat.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${filename}.docx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success('Laporan Word berhasil dibuat dengan template asli.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Template Word gagal dibuat.')
    } finally { setExporting(false) }
  }
  return <div className="page-stack ph-report-page">
    <PageHeader eyebrow={<div className="overline">Hapus Buku · Monitoring</div>} title={collectionNavigationLabels.phReport} description="Pilih tanggal dan KC untuk melihat data Visitin menurut bagian template. Salin semua informasi atau per bagian ke template laporan Anda." actions={<Button type="button" variant="outline" onClick={() => { setClosing(defaultClosingDate); setActual(todayJakarta()); setOfficeCode('') }}><RefreshCw size={15} /> Atur ulang</Button>} />
    <section className="ph-report-filters" aria-label="Filter laporan PH">
      <div className="form-field"><Label htmlFor="ph-report-date">Tanggal monitoring</Label><Input id="ph-report-date" type="date" min={addDays(closing, 1)} value={actual} onChange={(e) => setActual(e.target.value || todayJakarta())} /></div>
      <div className="form-field"><Label htmlFor="ph-report-closing">Tanggal snapshot / closing PH</Label><Input id="ph-report-closing" type="date" max={addDays(actual, -1)} value={closing} onChange={(e) => { const d = e.target.value || defaultClosingDate; setClosing(d); if (actual <= d) setActual(addDays(d, 1)) }} /></div>
      <div className="form-field"><Label htmlFor="ph-report-office">Kantor cabang (KC)</Label><select id="ph-report-office" className="ph-report-select" value={officeCode} onChange={(e) => setOfficeCode(e.target.value)}><option value="">Pilih KC</option>{offices.map((x) => <option key={x.kode_kantor} value={x.kode_kantor}>{x.nama_kantor} · {x.kode_kantor}</option>)}</select></div>
      {selectedOffice && <div className="ph-report-selected-office"><span>Wilayah</span><strong>{selectedOffice.korwil_label || selectedOffice.korwil || '—'}</strong></div>}
    </section>
    {state === 'loading' && <div className="ph-report-state" role="status">Memuat rekap data Visitin…</div>}
    {state === 'error' && <div className="ph-report-state error" role="alert"><span>{error}</span><Button variant="outline" onClick={() => setRefresh((n) => n + 1)}>Coba lagi</Button></div>}
    {state === 'ready' && !officeCode && <div className="ph-report-state"><FileText size={19} /><strong>Pilih satu KC untuk melihat rekapnya.</strong><span>Daftar kantor mengikuti cakupan akses akun.</span></div>}
    {state === 'ready' && officeCode && data && <>
      <section className="ph-report-summary-bar"><div><span>Kunjungan hari ini</span><strong>{count(data.visits.length)}</strong></div><div><span>PIC mencatat kunjungan</span><strong>{count(new Set(data.visits.map((v) => v.employeeId)).size)}</strong></div><div><span>Debitur membayar</span><strong>{data.paymentReady ? count(data.paymentSummary?.total_accounts || 0) : '—'}</strong></div><div><span>Penerimaan aktual</span><strong>{data.paymentReady ? money(data.paymentSummary?.total_amount_call) : '—'}</strong></div><div className="ph-report-summary-actions"><Button type="button" variant="outline" onClick={() => void exportWord()} disabled={exporting}>{exporting ? <RefreshCw size={15} className="spin" /> : <Download size={15} />}{exporting ? 'Menyiapkan Word…' : 'Unduh Word'}</Button><Button type="button" onClick={() => void copy(allText, 'all')} disabled={!allText}>{copied === 'all' ? <ClipboardCheck size={16} /> : <Clipboard size={16} />}{copied === 'all' ? 'Tersalin' : 'Salin seluruh rekap'}</Button></div></section>
      {data.paymentMessage && !data.paymentReady && <div className="ph-report-notice">{data.paymentMessage}</div>}
      <div className="ph-report-blocks">{sections.map((s) => <article className="ph-report-block" key={s.id}><div className="ph-report-block-heading"><h2>{s.title}</h2><Button type="button" size="sm" variant="outline" onClick={() => void copy(`${s.title}\n${s.text}`, s.id)}>{copied === s.id ? <ClipboardCheck size={14} /> : <Clipboard size={14} />}{copied === s.id ? 'Tersalin' : 'Salin bagian'}</Button></div><ReportSectionContent section={s} /></article>)}</div>
      <div className="ph-report-footnote">Data ditarik dari rekap kunjungan, daftar PH, mapping PIC, dan daftar pegawai aktif sesuai KC serta tanggal yang dipilih. Isian kondisi debitur disajikan dari hasil dan catatan kunjungan agar bisa dicocokkan dengan kategori pada template.</div>
    </>}
  </div>
}
