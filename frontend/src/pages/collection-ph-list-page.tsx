import { useCallback, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Link, useSearchParams } from 'react-router-dom'
import { BadgeCheck, Building2, CalendarDays, Coins, Download, FileSpreadsheet, Footprints, FolderKanban, MapPin, Save, Search, ShieldCheck, ShieldX, TriangleAlert, Upload, UserRoundCog, Wallet, X } from 'lucide-react'
import { toast } from 'sonner'
import { VisitinTable, type DataTableServerColumnFilter, type DataTableServerSorting } from '@/components/data-table'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { CollectionReportToggle } from '@/components/collection-toolbar-actions'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { appContext } from '@/lib/app-context'
import { requireXlsxBlob } from '@/lib/xlsx-download'
import {
  assignPhPics,
  formatPhCurrency as formatCurrency,
  formatPhDate as formatSourceDate,
  importPhPicMappings,
  loadPhList,
  loadPhPicEmployees,
  loadPhRegionOptions,
  type PhDebtor,
  type PhListResponse,
  type PhPicEmployee,
  type PhPicImportSkippedEmployee,
} from '@/lib/collection-ph-api'

type LoadState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

const countFormatter = new Intl.NumberFormat('id-ID')

type PhPicImportRow = { no_rekening: string; id_peg: string; kode_kantor?: string; source_row: number }

function parseMappingRecords(records: string[][], sourceRows = records.map((_, index) => index + 1)): PhPicImportRow[] {
  if (records.length < 2) throw new Error('File belum berisi baris mapping.')

  const headers = records[0].map((value) => value.trim().toLowerCase().replace(/\s+/g, '_'))
  const accountIndex = headers.findIndex((value) => ['no_rekening', 'nomor_rekening'].includes(value))
  const employeeIndex = headers.findIndex((value) => ['id_peg', 'id_pegawai', 'employee_id'].includes(value))
  const officeIndex = headers.indexOf('kode_kantor')
  if (accountIndex < 0 || employeeIndex < 0) {
    throw new Error('Header file harus memuat kolom no_rekening dan id_peg.')
  }

  const imported: PhPicImportRow[] = []
  const seenAccounts = new Set<string>()
  for (let index = 1; index < records.length; index += 1) {
    const account = (records[index][accountIndex] || '').trim().replace(/^'/, '')
    const employeeId = (records[index][employeeIndex] || '').trim().replace(/^'/, '')
    const office = officeIndex >= 0 ? (records[index][officeIndex] || '').trim().replace(/^'/, '') : ''
    const sourceRow = sourceRows[index] || index + 1
    if (!account && !employeeId) continue
    if (!employeeId) continue
    if (!account) throw new Error(`Baris ${sourceRow}: id_peg terisi tetapi no_rekening kosong.`)
    const mappingKey = office ? `${office}\u0000${account}` : account
    if (seenAccounts.has(mappingKey)) throw new Error(`Nomor rekening ${account} muncul lebih dari sekali di file.`)
    seenAccounts.add(mappingKey)
    imported.push({ no_rekening: account, id_peg: employeeId, source_row: sourceRow, ...(office ? { kode_kantor: office } : {}) })
    if (imported.length > 100000) throw new Error('Maksimal 100.000 mapping dalam satu file.')
  }
  if (imported.length === 0) throw new Error('Belum ada baris mapping yang bisa diimpor.')
  return imported.sort((left, right) => (left.kode_kantor || '').localeCompare(right.kode_kantor || '', 'id') || left.no_rekening.localeCompare(right.no_rekening, 'id'))
}

function parseMappingCsv(content: string): PhPicImportRow[] {
  const source = content.replace(/^\uFEFF/, '')
  const firstLine = source.split(/\r?\n/, 1)[0] || ''
  const delimiters = [',', ';', '\t']
  const delimiter = delimiters.reduce((best, candidate) => {
    const count = firstLine.split(candidate).length - 1
    return count > best.count ? { delimiter: candidate, count } : best
  }, { delimiter: ',', count: -1 }).delimiter
  const records: string[][] = []
  const sourceRows: number[] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let physicalRow = 1
  let recordStartRow = 1
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        field += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (!quoted && character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1
      if (quoted) {
        field += '\n'
        physicalRow += 1
        continue
      }
      row.push(field)
      if (row.some((value) => value.trim() !== '')) {
        records.push(row)
        sourceRows.push(recordStartRow)
      }
      row = []
      field = ''
      physicalRow += 1
      recordStartRow = physicalRow
    } else {
      field += character
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    if (row.some((value) => value.trim() !== '')) {
      records.push(row)
      sourceRows.push(recordStartRow)
    }
  }
  if (quoted) throw new Error('Format CSV tidak lengkap: tanda kutip belum ditutup.')
  return parseMappingRecords(records, sourceRows)
}

async function readXlsxEntry(buffer: ArrayBuffer, targetName: string): Promise<string> {
  const view = new DataView(buffer)
  let endRecord = -1
  for (let offset = buffer.byteLength - 22; offset >= Math.max(0, buffer.byteLength - 65557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endRecord = offset
      break
    }
  }
  if (endRecord < 0) throw new Error('File XLSX tidak memiliki indeks ZIP yang valid.')
  const entryCount = view.getUint16(endRecord + 10, true)
  let directoryOffset = view.getUint32(endRecord + 16, true)
  const decoder = new TextDecoder()
  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(directoryOffset, true) !== 0x02014b50) throw new Error('Struktur workbook XLSX tidak valid.')
    const method = view.getUint16(directoryOffset + 10, true)
    const compressedSize = view.getUint32(directoryOffset + 20, true)
    const nameLength = view.getUint16(directoryOffset + 28, true)
    const extraLength = view.getUint16(directoryOffset + 30, true)
    const commentLength = view.getUint16(directoryOffset + 32, true)
    const localOffset = view.getUint32(directoryOffset + 42, true)
    const name = decoder.decode(new Uint8Array(buffer, directoryOffset + 46, nameLength))
    if (name === targetName) {
      const localNameLength = view.getUint16(localOffset + 26, true)
      const localExtraLength = view.getUint16(localOffset + 28, true)
      const start = localOffset + 30 + localNameLength + localExtraLength
      const compressed = new Uint8Array(buffer, start, compressedSize).slice()
      if (method === 0) return decoder.decode(compressed)
      if (method !== 8) throw new Error('Metode kompresi workbook XLSX belum didukung.')
      if (!globalThis.DecompressionStream) throw new Error('Browser ini belum mendukung pembacaan file XLSX. Simpan file sebagai CSV UTF-8 lalu unggah kembali.')
      const Decompressor = globalThis.DecompressionStream as unknown as new (format: string) => TransformStream<Uint8Array, Uint8Array>
      const stream = new Blob([compressed]).stream().pipeThrough(new Decompressor('deflate-raw'))
      return await new Response(stream).text()
    }
    directoryOffset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`Bagian ${targetName} tidak ditemukan dalam workbook.`)
}

async function parseMappingXlsx(file: File): Promise<PhPicImportRow[]> {
  const buffer = await file.arrayBuffer()
  const sharedStrings = await readXlsxEntry(buffer, 'xl/sharedStrings.xml').catch(() => '')
  const sharedDocument = sharedStrings ? new DOMParser().parseFromString(sharedStrings, 'application/xml') : null
  const sharedValues = sharedDocument
    ? Array.from(sharedDocument.getElementsByTagName('si')).map((item) => Array.from(item.getElementsByTagName('t')).map((node) => node.textContent || '').join(''))
    : []
  const sheetXml = await readXlsxEntry(buffer, 'xl/worksheets/sheet1.xml')
  const documentXml = new DOMParser().parseFromString(sheetXml, 'application/xml')
  if (documentXml.getElementsByTagName('parsererror').length > 0) throw new Error('Isi worksheet XLSX tidak valid.')
  const rowNodes = Array.from(documentXml.getElementsByTagName('row'))
  const records = rowNodes.map((row) => {
    const values: string[] = []
    Array.from(row.getElementsByTagName('c')).forEach((cell) => {
      const reference = cell.getAttribute('r') || ''
      const letters = reference.match(/^[A-Z]+/)?.[0] || ''
      const columnIndex = Array.from(letters).reduce((result, character) => result * 26 + character.charCodeAt(0) - 64, 0) - 1
      const type = cell.getAttribute('t')
      const rawValue = cell.getElementsByTagName('v')[0]?.textContent || ''
      const inlineValue = Array.from(cell.getElementsByTagName('t')).map((node) => node.textContent || '').join('')
      const value = type === 's' ? sharedValues[Number(rawValue)] || '' : type === 'inlineStr' ? inlineValue : rawValue
      if (columnIndex >= 0) values[columnIndex] = value
    })
    return values
  })
  const sourceRows = rowNodes.map((row, index) => Number(row.getAttribute('r')) || index + 1)
  return parseMappingRecords(records, sourceRows)
}

function downloadSkippedMappingReport(rows: PhPicImportSkippedEmployee[]) {
  const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`
  const csv = [
    ['baris_file', 'id_peg', 'kode_kantor'].map(escapeCsv).join(','),
    ...rows.map((row) => [row.row_number, row.id_peg, row.office_code].map(escapeCsv).join(',')),
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'id-pegawai-dilewati.csv'
  link.click()
  URL.revokeObjectURL(url)
}

function todayJakarta() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>

  return `${parts.year}-${parts.month}-${parts.day}`
}

function nextDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

function defaultActualDate(closingDate: string) {
  const today = todayJakarta()
  return today > closingDate ? today : nextDate(closingDate)
}

function currentMonthPromiseRange(value: string) {
  const [year, month] = value.split('-').map(Number)
  const monthText = String(month).padStart(2, '0')
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return {
    from: `${year}-${monthText}-01`,
    to: `${year}-${monthText}-${String(lastDay).padStart(2, '0')}`,
  }
}

function writeoffYearOptions() {
  const currentYear = Number(todayJakarta().slice(0, 4))
  return [
    { value: 'all', label: 'Semua tahun' },
    { value: 'before_2020', label: '<= 2019' },
    ...Array.from({ length: Math.max(0, currentYear - 2019) }, (_, index) => {
      const year = String(2020 + index)
      return { value: year, label: year }
    }),
  ]
}

export function CollectionPhListPage() {
  const [entrySearchParams] = useSearchParams()
  const entryCreated = entrySearchParams.get('created') || '2026-11-30'
  const entryActualDate = entrySearchParams.get('actual_date') || defaultActualDate(entryCreated)
  const entryPicStatus = entrySearchParams.get('pic_status')
  const entryTeamType = entrySearchParams.get('team_type')
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [korwilFilter, setKorwilFilter] = useState(entrySearchParams.get('korwil') || 'all')
  const [officeFilter, setOfficeFilter] = useState(entrySearchParams.get('kode_kantor') || 'all')
  const [createdFilter, setCreatedFilter] = useState(entryCreated)
  const [actualDate, setActualDate] = useState(entryActualDate)
  const [writeoffYear, setWriteoffYear] = useState('all')
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [visitStatus, setVisitStatus] = useState('all')
  const [picStatus, setPicStatus] = useState<'all' | 'mapped' | 'unmapped'>(entryPicStatus === 'mapped' || entryPicStatus === 'unmapped' ? entryPicStatus : 'all')
  const [teamType, setTeamType] = useState<'all' | 'task_force' | 'dpk'>(entryTeamType === 'task_force' || entryTeamType === 'dpk' ? entryTeamType : 'all')
  const [promiseAction, setPromiseAction] = useState('all')
  const [allPtpPromises, setAllPtpPromises] = useState(false)
  const [visitFrequency, setVisitFrequency] = useState('all')
  const [kabupatenFilter, setKabupatenFilter] = useState('all')
  const [kecamatanFilter, setKecamatanFilter] = useState('all')
  const [desaFilter, setDesaFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [serverSorting, setServerSorting] = useState<DataTableServerSorting>(null)
  const [reload, setReload] = useState(0)
  const [mappingMode, setMappingMode] = useState(false)
  const [selectedAccounts, setSelectedAccounts] = useState<Array<{ kode_kantor: string; nomor_rekening: string }>>([])
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [employees, setEmployees] = useState<PhPicEmployee[]>([])
  const [employeesLoading, setEmployeesLoading] = useState(false)
  const [employeesError, setEmployeesError] = useState('')
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [assignmentSaving, setAssignmentSaving] = useState(false)
  const [employeeReload, setEmployeeReload] = useState(0)
  const [mappingImportOpen, setMappingImportOpen] = useState(false)
  const [mappingImportRows, setMappingImportRows] = useState<PhPicImportRow[]>([])
  const [mappingImportFile, setMappingImportFile] = useState('')
  const [mappingImportError, setMappingImportError] = useState('')
  const [mappingImportSkipped, setMappingImportSkipped] = useState<PhPicImportSkippedEmployee[]>([])
  const [mappingImportSaving, setMappingImportSaving] = useState(false)
  const [mappingExporting, setMappingExporting] = useState(false)
  const [listExporting, setListExporting] = useState(false)
  const [mappingImportProgress, setMappingImportProgress] = useState(0)
  const [filterOpen, setFilterOpen] = useState(false)

  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const canManagePhMapping = appContext?.canManagePhMapping === true
  const canExportPhMapping = appContext?.phMappingActions?.canExport === true

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const canLoadQuickly = paymentStatus === 'all'
  const params = useMemo(() => {
    const value = new URLSearchParams({ page: String(page), per_page: String(perPage) })
    value.set('lightweight', '1')
    value.set('created', createdFilter)
    value.set('actual_date', actualDate)
    value.set('payment_status', paymentStatus)
    value.set('pic_status', picStatus)
    value.set('team_type', teamType)
    value.set('writeoff_year', writeoffYear)
    value.set('visit_status', visitStatus)
    value.set('promise_action', promiseAction)
    const promiseBounds = currentMonthPromiseRange(actualDate)
    value.set('promise_due_from', allPtpPromises ? '1000-01-01' : promiseBounds.from)
    value.set('promise_due_to', allPtpPromises ? '9999-12-30' : promiseBounds.to)
    value.set('visit_frequency', visitFrequency)
    if (serverSorting) {
      value.set('sort_by', serverSorting.id)
      value.set('sort_dir', serverSorting.desc ? 'desc' : 'asc')
    }
    if (kabupatenFilter !== 'all') value.set('kabupaten_kota', kabupatenFilter)
    if (kecamatanFilter !== 'all') value.set('kecamatan', kecamatanFilter)
    if (desaFilter !== 'all') value.set('desa', desaFilter)
    if (korwilFilter !== 'all') value.set('korwil', korwilFilter)
    if (debouncedSearch) value.set('q', debouncedSearch)
    if (officeFilter !== 'all') value.set('kode_kantor', officeFilter)
    return value
  }, [actualDate, allPtpPromises, createdFilter, debouncedSearch, desaFilter, kabupatenFilter, kecamatanFilter, korwilFilter, officeFilter, page, paymentStatus, perPage, picStatus, promiseAction, serverSorting, teamType, visitFrequency, visitStatus, writeoffYear])
  const summaryParams = useMemo(() => {
    const value = new URLSearchParams(params)
    value.delete('page')
    value.delete('per_page')
    value.delete('sort_by')
    value.delete('sort_dir')
    return value
  }, [params])
  const summaryKey = ['collection', 'ph-list-summary', basePath, reload, summaryParams.toString()]
  const cachedSummary = queryClient.getQueryData<PhListResponse['summary']>(summaryKey)
  const includeSummary = page === 1 || !cachedSummary
  const pageParams = useMemo(() => {
    const value = new URLSearchParams(params)
    value.set('include_summary', includeSummary ? '1' : '0')
    return value
  }, [includeSummary, params])
  const quickParams = useMemo(() => {
    const value = new URLSearchParams(pageParams)
    if (canLoadQuickly) {
      value.set('fast', '1')
    }
    return value
  }, [canLoadQuickly, pageParams])
  const completeParams = pageParams
  const quickQuery = useQuery({
    queryKey: ['collection', 'ph-list', 'quick', basePath, reload, quickParams.toString()],
    queryFn: async ({ signal }) => {
      const result = await loadPhList(basePath, new URLSearchParams(quickParams), signal)
      return result.summary ? result : { ...result, summary: cachedSummary ?? result.summary }
    },
    enabled: canLoadQuickly,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const needsAmountRefresh = Boolean(quickQuery.data && (
    !quickQuery.data.amount_call.available || quickQuery.data.amount_call.stale ||
    !quickQuery.data.balance_amount_call?.available || quickQuery.data.balance_amount_call?.stale
  ))
  const completeQuery = useQuery({
    queryKey: ['collection', 'ph-list', 'complete', basePath, reload, completeParams.toString()],
    queryFn: async ({ signal }) => {
      const result = await loadPhList(basePath, new URLSearchParams(completeParams), signal)
      return result.summary ? result : { ...result, summary: cachedSummary ?? result.summary }
    },
    enabled: !canLoadQuickly || (quickQuery.isSuccess && !quickQuery.isPlaceholderData && needsAmountRefresh),
    staleTime: 30_000,
  })
  const pageData = completeQuery.data ?? (canLoadQuickly ? quickQuery.data : undefined) ?? null
  const data = pageData && !pageData.summary && cachedSummary ? { ...pageData, summary: cachedSummary } : pageData
  const officeOptions = data?.offices ?? []
  const korwilOptions = data?.korwils ?? []
  const requestError = !data ? (completeQuery.error ?? quickQuery.error) : null
  const requestErrorStatus = typeof requestError === 'object' && requestError !== null && 'status' in requestError
    ? Number((requestError as { status?: unknown }).status)
    : 0
  const state: LoadState = data ? 'ready'
    : (canLoadQuickly ? quickQuery.isPending || quickQuery.isFetching : completeQuery.isPending || completeQuery.isFetching) ? 'loading'
      : requestErrorStatus === 401 ? 'unauthorized'
        : requestErrorStatus === 403 ? 'forbidden'
          : requestErrorStatus === 404 ? 'unavailable'
            : 'error'
  const errorMessage = requestError instanceof Error
    ? requestError.message
    : state === 'forbidden' ? 'Akun ini belum memiliki akses Hapus Buku.'
      : state === 'unavailable' ? 'Data PH lokal tidak aktif di lingkungan ini.'
        : 'Daftar PH gagal dimuat. Coba lagi.'
  const amountCallRefreshing = canLoadQuickly && Boolean(quickQuery.data) && !quickQuery.isPlaceholderData && completeQuery.isFetching && !completeQuery.data
  const amountCallRefreshError = canLoadQuickly && Boolean(quickQuery.data) && !quickQuery.isPlaceholderData && completeQuery.isError
    ? completeQuery.error instanceof Error ? completeQuery.error.message : 'Saldo dan rekap belum dapat diperbarui.'
    : ''

  useEffect(() => {
    if (!data || (canLoadQuickly ? quickQuery.isPlaceholderData : completeQuery.isPlaceholderData)) return
    if (includeSummary && data.summary) queryClient.setQueryData(summaryKey, data.summary)
    setPaymentStatus((current) => current === data.filters.payment_status ? current : data.filters.payment_status)
    setPicStatus((current) => current === data.filters.pic_status ? current : data.filters.pic_status)
    setTeamType((current) => current === data.filters.team_type ? current : data.filters.team_type)
    setWriteoffYear((current) => current === data.filters.writeoff_year ? current : data.filters.writeoff_year)
    setVisitStatus((current) => current === data.filters.visit_status ? current : data.filters.visit_status)
  }, [canLoadQuickly, completeQuery.isPlaceholderData, data, includeSummary, queryClient, quickQuery.isPlaceholderData, summaryKey])

  const regionParams = useMemo(() => {
    const value = new URLSearchParams({ created: createdFilter })
    if (korwilFilter !== 'all') value.set('korwil', korwilFilter)
    if (officeFilter !== 'all') value.set('kode_kantor', officeFilter)
    if (kabupatenFilter !== 'all') value.set('kabupaten_kota', kabupatenFilter)
    if (kecamatanFilter !== 'all') value.set('kecamatan', kecamatanFilter)
    return value
  }, [createdFilter, korwilFilter, officeFilter, kabupatenFilter, kecamatanFilter])
  const regionQuery = useQuery({
    queryKey: ['collection', 'ph-region-options', basePath, regionParams.toString()],
    queryFn: ({ signal }) => loadPhRegionOptions(basePath, new URLSearchParams(regionParams), signal),
    enabled: filterOpen,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    setSelectedAccounts([])
    setMappingMode(false)
    setAssignmentOpen(false)
  }, [actualDate, allPtpPromises, createdFilter, debouncedSearch, desaFilter, kabupatenFilter, kecamatanFilter, korwilFilter, officeFilter, paymentStatus, picStatus, promiseAction, teamType, visitFrequency, visitStatus, writeoffYear])

  const mappingOfficeCode = selectedAccounts[0]?.kode_kantor || ''
  const mappingOfficeName = data?.offices.find((office) => office.kode_kantor === mappingOfficeCode)?.nama_kantor || `Kantor ${mappingOfficeCode || '-'}`

  useEffect(() => {
    if (!assignmentOpen || !mappingOfficeCode) return

    const controller = new AbortController()
    setEmployeesLoading(true)
    setEmployeesError('')
    setEmployees([])
    setSelectedEmployeeId('')
    queryClient.fetchQuery({
      queryKey: ['collection', 'ph-pic-employees', basePath, mappingOfficeCode, createdFilter, employeeReload],
      queryFn: ({ signal }) => loadPhPicEmployees(basePath, mappingOfficeCode, createdFilter, signal),
      staleTime: 5 * 60_000,
    })
      .then((response) => { if (!controller.signal.aborted) setEmployees(response.employees) })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        setEmployeesError(error instanceof Error ? error.message : 'Daftar pegawai kantor gagal dimuat.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setEmployeesLoading(false)
      })

    return () => controller.abort()
  }, [assignmentOpen, basePath, createdFilter, employeeReload, mappingOfficeCode, queryClient])

  const pagination = data?.pagination
  const firstResult = pagination && pagination.total_rows > 0
    ? (pagination.page - 1) * pagination.per_page + 1
    : 0
  const lastResult = pagination
    ? Math.min(pagination.page * pagination.per_page, pagination.total_rows)
    : 0

  function updateSearch(value: string) {
    setSearch(value)
    setPage(1)
  }

  function updatePerPage(value: string) {
    setPerPage(Number(value))
    setPage(1)
  }

  function updateOffice(value: string) {
    setOfficeFilter(value)
    resetGeographyFilters()
    setPage(1)
  }

  function updateKorwil(value: string) {
    setKorwilFilter(value)
    setOfficeFilter('all')
    resetGeographyFilters()
    setPage(1)
  }

  function resetGeographyFilters() {
    setKabupatenFilter('all')
    setKecamatanFilter('all')
    setDesaFilter('all')
  }

  function resetAdditionalFilters() {
    setCreatedFilter('2026-11-30')
    setActualDate(defaultActualDate('2026-11-30'))
    setPerPage(25)
    setWriteoffYear('all')
    setPaymentStatus('all')
    setPicStatus('all')
    setTeamType('all')
    setVisitStatus('all')
    setPromiseAction('all')
    setAllPtpPromises(false)
    setVisitFrequency('all')
    resetGeographyFilters()
    setPage(1)
  }

  function updateClosingDate(value: string) {
    const nextClosingDate = value || '2026-11-30'
    setCreatedFilter(nextClosingDate)
    setActualDate((current) => current <= nextClosingDate ? nextDate(nextClosingDate) : current)
    setPage(1)
  }

  const toggleSelection = useCallback((debtor: PhDebtor, checked: boolean) => {
    const officeCode = debtor.kode_kantor || ''
    if (!officeCode) {
      toast.error('Kode kantor rekening ini tidak tersedia.')
      return
    }
    if (checked && mappingOfficeCode && mappingOfficeCode !== officeCode) {
      toast.error('Satu mapping hanya dapat berisi rekening dari satu kantor.')
      return
    }
    const alreadySelected = selectedAccounts.some((account) => account.kode_kantor === officeCode && account.nomor_rekening === debtor.nomor_rekening)
    if (checked && !alreadySelected && selectedAccounts.length >= 100) {
      toast.error('Maksimal 100 rekening dalam satu mapping.')
      return
    }
    setSelectedAccounts((current) => {
      const exists = current.some((account) => account.kode_kantor === officeCode && account.nomor_rekening === debtor.nomor_rekening)
      if (checked) return exists ? current : [...current, { kode_kantor: officeCode, nomor_rekening: debtor.nomor_rekening }]
      return current.filter((account) => account.kode_kantor !== officeCode || account.nomor_rekening !== debtor.nomor_rekening)
    })
  }, [mappingOfficeCode, selectedAccounts, toast])

  function cancelMappingSelection() {
    setSelectedAccounts([])
    setMappingMode(false)
    setAssignmentOpen(false)
  }

  async function saveMapping() {
    if (!mappingOfficeCode || !selectedEmployeeId || selectedAccounts.length === 0) return
    setAssignmentSaving(true)
    try {
      const result = await assignPhPics(basePath, {
        kode_kantor: mappingOfficeCode,
        created: createdFilter,
        accounts: selectedAccounts.map((account) => account.nomor_rekening),
        employee_id: selectedEmployeeId,
      })
      toast.success(`${countFormatter.format(result.mapped_accounts)} rekening dipetakan ke ${result.employee.full_name}.`)
      setAssignmentOpen(false)
      setSelectedAccounts([])
      setMappingMode(false)
      setReload((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Mapping PIC gagal disimpan.')
    } finally {
      setAssignmentSaving(false)
    }
  }

  async function downloadMappingExcel() {
    setMappingExporting(true)
    try {
      const params = new URLSearchParams({ action: 'collection_ph_pic_export', created: createdFilter })
      if (officeFilter !== 'all') params.set('kode_kantor', officeFilter)
      const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'text/csv' },
      })
      if (!response.ok) {
        let message = 'Ekspor seluruh data PH gagal dibuat.'
        try {
          const payload = await response.json() as { message?: string }
          message = payload.message || message
        } catch { /* Respons error bukan JSON. */ }
        throw new Error(message)
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `mapping-hapus-buku-${createdFilter}${officeFilter !== 'all' ? `-kantor-${officeFilter}` : ''}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ekspor mapping gagal dibuat.')
    } finally {
      setMappingExporting(false)
    }
  }

  async function downloadPhListExcel() {
    if (listExporting) return
    setListExporting(true)
    try {
      const params = new URLSearchParams(summaryParams)
      params.set('action', 'collection_ph_list_export')
      params.set('lightweight', '1')
      params.delete('page')
      params.delete('per_page')
      params.delete('include_summary')
      params.delete('fast')
      if (search.trim()) params.set('q', search.trim())
      else params.delete('q')
      const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      })
      const blob = await requireXlsxBlob(response, 'Ekspor daftar PH gagal dibuat.')
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `daftar-hapus-buku-${createdFilter}-${actualDate}.xlsx`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('File Excel daftar PH berhasil diunduh.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ekspor daftar PH gagal dibuat.')
    } finally {
      setListExporting(false)
    }
  }

  async function readMappingCsv(file?: File) {
    setMappingImportRows([])
    setMappingImportFile(file?.name || '')
    setMappingImportError('')
    setMappingImportSkipped([])
    setMappingImportProgress(0)
    if (!file) return
    try {
      const rows = file.name.toLowerCase().endsWith('.xlsx')
        ? await parseMappingXlsx(file)
        : parseMappingCsv(await file.text())
      setMappingImportRows(rows)
    } catch (error) {
      setMappingImportError(error instanceof Error ? error.message : 'File mapping tidak dapat dibaca.')
    }
  }

  async function saveImportedMappings() {
    if (!mappingImportRows.length) return
    setMappingImportSaving(true)
    setMappingImportProgress(0)
    let processed = 0
    let skipped: PhPicImportSkippedEmployee[] = []
    try {
      for (let start = 0; start < mappingImportRows.length; start += 5000) {
        const result = await importPhPicMappings(basePath, {
          created: createdFilter,
          ...(officeFilter !== 'all' ? { kode_kantor: officeFilter } : {}),
          mappings: mappingImportRows.slice(start, start + 5000),
        })
        processed += result.mapped_count
        skipped = skipped.concat(result.skipped_invalid_employees)
        setMappingImportProgress(processed)
      }
      setMappingImportSkipped(skipped)
      setMappingImportRows([])
      setMappingImportError('')
      if (skipped.length > 0) {
        const message = `${countFormatter.format(processed)} rekening berhasil dipetakan. ${countFormatter.format(skipped.length)} baris dengan id_peg tidak aktif dilewati; lihat daftar pada jendela ini.`
        toast.warning(message)
      } else {
        toast.success(`${countFormatter.format(processed)} rekening berhasil dipetakan.`)
        setMappingImportOpen(false)
        setMappingImportFile('')
        setMappingImportProgress(0)
      }
      setReload((current) => current + 1)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Mapping dari file gagal disimpan.'
      const message = processed > 0 ? `${countFormatter.format(processed)} rekening sudah tersimpan sebelum proses berhenti. ${reason}` : reason
      setMappingImportSkipped(skipped)
      setMappingImportProgress(processed)
      setMappingImportError(message)
      toast.error(message)
      if (processed > 0) setReload((current) => current + 1)
    } finally {
      setMappingImportSaving(false)
    }
  }

  const tableColumns = useMemo<ColumnDef<PhDebtor>[]>(() => [
    { id: 'debtor', accessorKey: 'nama_nasabah', header: mappingMode ? 'Pilih · Debitur / rekening' : 'Debitur / rekening', cell: ({ row }) => {
      const debtor = row.original
      return <div className="ph-debtor-cell-inner">
        {mappingMode && <Checkbox
          className="ph-debtor-checkbox"
          checked={selectedAccounts.some((account) => account.kode_kantor === debtor.kode_kantor && account.nomor_rekening === debtor.nomor_rekening)}
          disabled={Boolean(mappingOfficeCode && mappingOfficeCode !== debtor.kode_kantor)}
          aria-label={`Pilih rekening ${debtor.nomor_rekening}`}
          onCheckedChange={(checked) => toggleSelection(debtor, checked === true)}
        />}
        <div className="ph-debtor-cell-details">
          <Link className="ph-debtor-link" to={debtorDetailHref(debtor.nomor_rekening, createdFilter, actualDate)}>
            <strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong>
            <small className="ph-debtor-account-number">{debtor.nomor_rekening || '—'}</small>
          </Link>
        </div>
      </div>
    } },
    { id: 'team_type', accessorKey: 'team_type', header: 'Tim', enableSorting: false, cell: ({ row }) => {
      const isDpk = row.original.team_type === 'dpk'
      return <Badge variant="outline" className={`ph-team-type-badge${isDpk ? ' is-dpk' : ''}`}>{isDpk ? 'DPK' : 'Task Force'}</Badge>
    } },
    { id: 'address', accessorKey: 'alamat', header: 'Alamat', cell: ({ row }) => <span className="ph-address-cell" title={row.original.alamat || undefined}>{row.original.alamat || '—'}</span> },
    { id: 'balance', accessorKey: 'saldo_hapus_buku', header: 'Plafond / Saldo PH', cell: ({ row }) => <div className="ph-dual-balance" aria-label={`Plafond ${formatCurrency(row.original.plafond)}; Saldo PH ${formatCurrency(row.original.saldo_ph)}`}><strong>{formatCurrency(row.original.plafond)}</strong><strong>{formatCurrency(row.original.saldo_ph)}</strong></div> },
    { id: 'amount_call', accessorKey: 'amount_call', header: 'Amount Collect', cell: ({ row }) => <><strong>{formatCurrency(row.original.amount_call ?? null)}</strong><span>Terakhir · {formatSourceDate(row.original.last_payment?.transaction_date ?? null)}</span></> },
    { id: 'payment_status', accessorKey: 'payment_status', header: 'Status bayar', cell: ({ row }) => <Badge variant="outline" className={`status-badge ${row.original.payment_status === 'paid' ? 'status-promise' : row.original.payment_status === 'unpaid' ? 'status-followup' : 'status-done'}`}>{paymentStatusLabel(row.original.payment_status)}</Badge> },
    { id: 'visit_status', accessorKey: 'last_visit_status', header: 'Status kunjungan', cell: ({ row }) => <><strong>{visitStatusLabel(row.original.last_visit_status)}</strong><span>{row.original.last_visit_code || 'Belum ada kunjungan'}{row.original.last_visit_at ? ` · ${formatSourceDate(row.original.last_visit_at.slice(0, 10))}` : ''}</span></> },
    { id: 'visit_frequency', accessorKey: 'visit_frequency', header: 'Kunjungan', cell: ({ row }) => `${countFormatter.format(row.original.visit_frequency || 0)}×` },
    { id: 'promise', accessorKey: 'last_promise_code', header: 'Janji terakhir', cell: ({ row }) => <><strong>{row.original.last_promise_code || '-'}</strong><span>{formatSourceDate(row.original.last_promise_at?.slice(0, 10) ?? null)}</span></> },
    { id: 'office', accessorKey: 'kode_kantor', header: 'Kantor / PIC', cell: ({ row }) => <div className="ph-office-pic">
      <span>{row.original.nama_kantor ? [row.original.kode_kantor, row.original.nama_kantor].filter(Boolean).join(' · ') : row.original.kode_kantor || '-'}</span>
      <small title={row.original.pic_employee_name || undefined}>{row.original.pic_employee_name ? `PIC · ${row.original.pic_employee_name}` : 'Belum dipetakan'}</small>
    </div> },
  ], [actualDate, createdFilter, mappingMode, mappingOfficeCode, selectedAccounts, toggleSelection])

  const serverColumnFilters: DataTableServerColumnFilter[] = [
    { id: 'debtor', label: 'Debitur / rekening / alamat', value: debouncedSearch, onChange: updateSearch, placeholder: 'Cari di semua kolom' },
    { id: 'payment_status', label: 'Status bayar', value: paymentStatus === 'all' ? '' : paymentStatus, onChange: (value) => { setPaymentStatus(value || 'all'); setPage(1) }, options: [{ value: 'paid', label: 'Sudah bayar' }, { value: 'unpaid', label: 'Belum bayar' }] },
    { id: 'visit_status', label: 'Status kunjungan', value: visitStatus === 'all' ? '' : visitStatus, onChange: (value) => { setVisitStatus(value || 'all'); setPage(1) }, options: [{ value: 'visited', label: 'Sudah dikunjungi' }, { value: 'contacted', label: 'Berhasil ditemui' }, { value: 'non_contacted', label: 'Belum berhasil ditemui' }, { value: 'none', label: 'Belum ada kunjungan' }] },
    { id: 'visit_frequency', label: 'Kunjungan', value: visitFrequency === 'all' ? '' : visitFrequency, onChange: (value) => { setVisitFrequency(value || 'all'); setPage(1) }, options: [{ value: '0', label: 'Belum pernah' }, { value: '1', label: '1 kali' }, { value: '2_3', label: '2–3 kali' }, { value: '4_plus', label: '4 kali atau lebih' }] },
    { id: 'promise', label: 'Janji terakhir', value: promiseAction === 'all' ? '' : promiseAction, onChange: (value) => { setPromiseAction(value || 'all'); setPage(1) }, options: [{ value: 'PTP', label: 'PTP' }, { value: 'PET', label: 'PET' }, { value: 'PPK', label: 'PPK' }, { value: 'LNS', label: 'LNS' }, { value: 'RES', label: 'RES' }, { value: 'none', label: 'Belum ada janji' }] },
    { id: 'office', label: 'Kantor', value: officeFilter === 'all' ? '' : officeFilter, onChange: (value) => updateOffice(value || 'all'), options: officeOptions.map((office) => ({ value: office.kode_kantor, label: `${office.kode_kantor} · ${office.nama_kantor}` })) },
  ]

  const kpiItems: VisitinKpiItem[] = [
    { id: 'ph-accounts', label: 'Rekening dalam daftar', value: data ? countFormatter.format(data.summary.total_accounts) : state === 'loading' ? '—' : '0', icon: <FolderKanban size={16} /> },
    { id: 'ph-balance', label: 'Total saldo PH', value: data ? formatCurrency(data.summary.total_saldo_ph) : state === 'loading' ? '—' : 'Rp 0', valueSize: 'compact', icon: <Wallet size={16} /> },
    { id: 'ph-amount-call', label: 'Amount Collect', value: data ? formatCurrency(data.summary.total_amount_call ?? null) : state === 'loading' ? '—' : 'Rp 0', valueSize: 'compact', icon: <Coins size={16} /> },
    { id: 'ph-promise-amount', label: 'Nominal janji bayar', value: data ? formatCurrency(data.summary.total_promise_amount ?? null) : state === 'loading' ? '—' : 'Rp 0', valueSize: 'compact', icon: <CalendarDays size={16} /> },
    { id: 'ph-visits', label: 'Kunjungan', value: data ? countFormatter.format(data.summary.total_visit_count ?? 0) : state === 'loading' ? '—' : '0', icon: <Footprints size={16} /> },
  ]

  const advancedFilters = <CollectionFiltersPopover
    open={filterOpen}
    onOpenChange={setFilterOpen}
    standardTrigger
    korwils={korwilOptions}
    offices={officeOptions}
    korwilValue={korwilFilter}
    officeValue={officeFilter}
    additionalActiveCount={Number(createdFilter !== '2026-11-30') + Number(actualDate !== defaultActualDate('2026-11-30')) + Number(writeoffYear !== 'all') + Number(paymentStatus !== 'all') + Number(picStatus !== 'all') + Number(teamType !== 'all') + Number(visitStatus !== 'all') + Number(promiseAction !== 'all') + Number(allPtpPromises) + Number(visitFrequency !== 'all') + Number(kabupatenFilter !== 'all') + Number(kecamatanFilter !== 'all') + Number(desaFilter !== 'all')}
    onKorwilChange={updateKorwil}
    onOfficeChange={updateOffice}
    onResetAdditional={resetAdditionalFilters}
    filterItems={[
      { id: 'writeoff-year', label: 'Tahun hapus buku', active: writeoffYear !== 'all', content: <FilterMenuSelect inline id="ph-writeoff-year-shortcut" ariaLabel="Filter tahun hapus buku" value={writeoffYear} onValueChange={(value) => { setWriteoffYear(value); setPage(1) }} options={writeoffYearOptions()} /> },
      { id: 'payment-status', label: 'Status bayar', active: paymentStatus !== 'all', content: <FilterMenuSelect inline id="ph-payment-status-shortcut" ariaLabel="Filter status pembayaran" value={paymentStatus} onValueChange={(value) => { setPaymentStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'paid', label: 'Sudah bayar' }, { value: 'unpaid', label: 'Belum bayar' }]} /> },
      { id: 'pic-status', label: 'Status mapping PIC', active: picStatus !== 'all', content: <FilterMenuSelect inline id="ph-pic-status-shortcut" ariaLabel="Filter status mapping PIC" value={picStatus} onValueChange={(value) => { setPicStatus(value as 'all' | 'mapped' | 'unmapped'); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'mapped', label: 'Sudah mapping' }, { value: 'unmapped', label: 'Belum mapping' }]} /> },
      { id: 'team-type', label: 'Tim pengelolaan', active: teamType !== 'all', content: <FilterMenuSelect inline id="ph-team-type-shortcut" ariaLabel="Filter tim pengelolaan" value={teamType} onValueChange={(value) => { setTeamType(value as 'all' | 'task_force' | 'dpk'); setPage(1) }} options={[{ value: 'all', label: 'Semua tim' }, { value: 'dpk', label: 'Tim DPK' }, { value: 'task_force', label: 'Tim Task Force' }]} /> },
      { id: 'visit-status', label: 'Status kunjungan terakhir', active: visitStatus !== 'all', content: <FilterMenuSelect inline id="ph-visit-status-shortcut" ariaLabel="Filter status kunjungan terakhir" value={visitStatus} onValueChange={(value) => { setVisitStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'contacted', label: 'Contacted' }, { value: 'non_contacted', label: 'Non-contacted' }, { value: 'visited', label: 'Sudah dikunjungi' }, { value: 'none', label: 'Belum ada kunjungan' }]} /> },
      { id: 'promise-action', label: 'Janji bayar terakhir', active: promiseAction !== 'all', content: <FilterMenuSelect inline id="ph-promise-action-shortcut" ariaLabel="Filter janji bayar terakhir" value={promiseAction} onValueChange={(value) => { setPromiseAction(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'none', label: 'Belum ada janji' }, { value: 'PTP', label: 'PTP · Promise to Pay' }, { value: 'PET', label: 'PET · Pick up Promise Taken' }, { value: 'PPK', label: 'PPK · Pick up Payment Collected' }, { value: 'LNS', label: 'LNS · Pelunasan' }, { value: 'RES', label: 'RES · Restruktur' }]} /> },
      { id: 'visit-frequency', label: 'Frekuensi kunjungan', active: visitFrequency !== 'all', content: <FilterMenuSelect inline id="ph-visit-frequency-shortcut" ariaLabel="Filter frekuensi kunjungan" value={visitFrequency} onValueChange={(value) => { setVisitFrequency(value); setPage(1) }} options={[{ value: 'all', label: 'Semua frekuensi' }, { value: '0', label: 'Belum dikunjungi' }, { value: '1', label: '1 kali' }, { value: '2_3', label: '2–3 kali' }, { value: '4_plus', label: '4 kali atau lebih' }]} /> },
      { id: 'kabupaten', label: 'Kabupaten / kota', active: kabupatenFilter !== 'all', content: <FilterMenuSelect inline id="ph-kabupaten-shortcut" ariaLabel="Filter kabupaten atau kota" value={kabupatenFilter} onValueChange={(value) => { setKabupatenFilter(value); setKecamatanFilter('all'); setDesaFilter('all'); setPage(1) }} options={[{ value: 'all', label: 'Semua kabupaten / kota' }, ...(regionQuery.data?.kabupaten_kota || []).map((value) => ({ value, label: value }))]} /> },
      { id: 'kecamatan', label: 'Kecamatan', active: kecamatanFilter !== 'all', content: <FilterMenuSelect inline id="ph-kecamatan-shortcut" ariaLabel="Filter kecamatan" value={kecamatanFilter} onValueChange={(value) => { setKecamatanFilter(value); setDesaFilter('all'); setPage(1) }} disabled={kabupatenFilter === 'all'} options={[{ value: 'all', label: 'Semua kecamatan' }, ...(regionQuery.data?.kecamatan || []).map((value) => ({ value, label: value }))]} /> },
      { id: 'desa', label: 'Desa', active: desaFilter !== 'all', content: <FilterMenuSelect inline id="ph-desa-shortcut" ariaLabel="Filter desa" value={desaFilter} onValueChange={(value) => { setDesaFilter(value); setPage(1) }} disabled={kabupatenFilter === 'all' || kecamatanFilter === 'all'} options={[{ value: 'all', label: 'Semua desa' }, ...(regionQuery.data?.desa || []).map((value) => ({ value, label: value }))]} /> },
    ]}
  />

  const snapshotControls = <div className="ph-snapshot-toolbar" role="group" aria-label="Tanggal snapshot">
    <label><span>Closing</span><Input className="ph-snapshot-toolbar-input" type="date" value={createdFilter} aria-label="Tanggal Closing" onChange={(event) => updateClosingDate(event.target.value)} /></label>
    <label><span>Actual</span><Input className="ph-snapshot-toolbar-input" type="date" value={actualDate} min={nextDate(createdFilter)} aria-label="Tanggal Actual" onChange={(event) => { setActualDate(event.target.value || defaultActualDate(createdFilter)); setPage(1) }} /></label>
  </div>

  const toolbarActions = <div className="collection-toolbar-actions">
    {snapshotControls}
    {advancedFilters}
    <label className="ph-list-ptp-scope" title={allPtpPromises ? 'Menampilkan PTP dengan tanggal janji apa pun' : 'Menampilkan PTP yang jatuh tempo bulan berjalan'}>
      <Checkbox
        checked={allPtpPromises}
        aria-label="Tampilkan semua PTP"
        onCheckedChange={(checked) => { setAllPtpPromises(checked === true); setPage(1) }}
      />
      <span>PTP</span>
    </label>
    <CollectionReportToggle view="list" />
    <Button type="button" variant="outline" className="ph-mapping-trigger ph-list-icon-action" aria-label="Ekspor Excel" title="Ekspor Excel" onClick={() => void downloadPhListExcel()} disabled={listExporting || state !== 'ready'}>
      <Download size={15} /><span>{listExporting ? 'Menyiapkan Excel…' : 'Ekspor Excel'}</span>
    </Button>
    {canManagePhMapping && (!mappingMode ? (
      <Button type="button" variant="outline" className="ph-mapping-trigger ph-mapping-start ph-list-icon-action" aria-label="Mapping rekening" title="Mapping rekening" onClick={() => { setSelectedAccounts([]); setMappingMode(true) }} disabled={state !== 'ready' || !data?.items.length}><UserRoundCog size={15} /><span>Mapping</span></Button>
    ) : <>
      <Button type="button" className="ph-mapping-trigger ph-list-icon-action" aria-label="Simpan mapping rekening" title="Simpan mapping rekening" onClick={() => setAssignmentOpen(true)} disabled={selectedAccounts.length === 0}><Save size={15} /><span><span className="ph-mapping-long-label">Simpan mapping</span><span className="ph-mapping-short-label">Simpan</span>{selectedAccounts.length ? ` · ${countFormatter.format(selectedAccounts.length)}` : ''}</span></Button>
      <Button type="button" variant="ghost" className="ph-mapping-cancel" aria-label="Batalkan pemilihan rekening" title="Batalkan pemilihan rekening" onClick={cancelMappingSelection}><X size={15} /><span>Batal</span></Button>
    </>)}
    {(canManagePhMapping || canExportPhMapping) && <Button type="button" variant="outline" className="ph-mapping-trigger ph-list-icon-action" aria-label="Excel mapping" title="Excel mapping" onClick={() => { setMappingImportOpen(true); setMappingImportRows([]); setMappingImportFile(''); setMappingImportError(''); setMappingImportSkipped([]); setMappingImportProgress(0) }} disabled={state !== 'ready'}><FileSpreadsheet size={15} /><span>Excel mapping</span></Button>}
  </div>

  return (
    <div className="page-stack ph-list-page">
      <PageHeader title={collectionNavigationLabels.phList} />
      <VisitinKpis items={kpiItems} ariaLabel="Ringkasan Hapus Buku" columns={5} className="ph-list-kpis" />
      <section className="ph-list-section">
        <div className="ph-list-header">
          <div className="ph-list-context">
            <span className="ph-list-scope" role="status"><ShieldCheck size={13} />{data?.scope.label || 'Cakupan mengikuti akses akun'}</span>
            <span className="ph-list-snapshot">Closing · {formatSourceDate(data?.filters.created || createdFilter)}</span>
            <span className="ph-list-snapshot">Actual · {formatSourceDate(actualDate)}</span>
          </div>
        </div>
        <div className="ph-list-content" aria-busy={state === 'loading'}>


          {mappingMode && <div className="ph-mapping-selection-bar" role="status">
            <div className="ph-mapping-selection-copy">
              <span className="ph-mapping-selection-label">Mode mapping PIC</span>
              <strong>{mappingOfficeCode
                ? `${countFormatter.format(selectedAccounts.length)} rekening dipilih · ${mappingOfficeCode} · ${mappingOfficeName}`
                : 'Pilih rekening dari satu kantor untuk mulai mapping.'}</strong>
            </div>
            <small>Rekening yang sudah memiliki PIC akan dipindahkan ke pegawai baru.</small>
          </div>}

          {state === 'loading' && <PhListLoading />}

          {state === 'ready' && amountCallRefreshing && <div className="ph-amount-call-notice" role="status">
            Daftar rekening sudah tampil. Saldo, Amount Collect, dan ringkasan pembayaran sedang diperbarui.
          </div>}

          {state === 'ready' && !amountCallRefreshing && amountCallRefreshError && <div className="ph-amount-call-notice" role="status">
            Daftar rekening tetap tersedia. {amountCallRefreshError}
          </div>}

          {state === 'ready' && !amountCallRefreshing && !amountCallRefreshError && data?.amount_call && (!data.amount_call.available || data.amount_call.stale) && <div className="ph-amount-call-notice" role="status">
            {data.amount_call.message || (data.amount_call.stale
              ? 'Menampilkan ringkasan pembayaran dari cache terakhir karena pembaruan belum berhasil.'
              : 'Ringkasan pembayaran belum tersedia. Data rekening PH tetap ditampilkan.')}
          </div>}

          {state === 'ready' && data && <>
            <VisitinTable
              columns={tableColumns}
              data={data.items}
              ariaLabel="Daftar rekening Hapus Buku"
              className="ph-desktop-table-wrap"
              variant="standard"
              mobileCardMode="auto"
              renderMobileRow={({ original: debtor }) => <PhMobileCard
                  debtor={debtor}
                  closingDate={createdFilter}
                  actualDate={actualDate}
                  selectionMode={mappingMode}
                  selected={selectedAccounts.some((account) => account.kode_kantor === debtor.kode_kantor && account.nomor_rekening === debtor.nomor_rekening)}
                  selectionDisabled={Boolean(mappingOfficeCode && mappingOfficeCode !== debtor.kode_kantor)}
                  onSelect={toggleSelection}
                />}
              enableSorting
              serverSorting={serverSorting}
              onServerSortingChange={(sorting) => { setServerSorting(sorting); setPage(1) }}
              serverColumnFilters={serverColumnFilters}
              emptyContent={<div className="credit-table-empty-content"><strong>{debouncedSearch ? 'Rekening tidak ditemukan' : 'Belum ada rekening yang cocok'}</strong><span>{debouncedSearch ? 'Ubah pencarian atau pilihan filter.' : 'Coba ubah filter Hapus Buku.'}</span></div>}
              externalFilterActive={Boolean(debouncedSearch || korwilFilter !== 'all' || officeFilter !== 'all' || createdFilter !== '2026-11-30' || actualDate !== defaultActualDate('2026-11-30') || writeoffYear !== 'all' || paymentStatus !== 'all' || picStatus !== 'all' || teamType !== 'all' || visitStatus !== 'all' || promiseAction !== 'all' || allPtpPromises || visitFrequency !== 'all' || kabupatenFilter !== 'all' || kecamatanFilter !== 'all' || desaFilter !== 'all')}
              onResetExternalFilters={() => { updateSearch(''); updateKorwil('all'); resetAdditionalFilters(); setServerSorting(null) }}
              toolbar={<div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => updateSearch(event.target.value)} placeholder="Cari nama, rekening, alamat, atau kantor…" aria-label="Cari data Hapus Buku" /></div>}
              toolbarAfterDate={toolbarActions}
              headerIcons={{ debtor: FolderKanban, address: MapPin, balance: Wallet, amount_call: Coins, payment_status: BadgeCheck, visit_status: MapPin, visit_frequency: Footprints, promise: CalendarDays, office: Building2 }}
              pagination={pagination ? {
                pageIndex: pagination.page - 1,
                pageSize: pagination.per_page,
                pageCount: pagination.total_pages,
                totalRows: pagination.total_rows,
                label: `Menampilkan ${countFormatter.format(firstResult)}–${countFormatter.format(lastResult)} dari ${countFormatter.format(pagination.total_rows)}`,
                pageSizeOptions: [25, 50, 100],
                onPageChange: (pageIndex) => setPage(pageIndex + 1),
                onPageSizeChange: (size) => updatePerPage(String(size)),
                statusText: 'Data diperbarui dari server',
              } : undefined}
              cellClassNames={{ debtor: 'ph-debtor-cell', address: 'ph-address-column-cell', balance: 'ph-dual-balance-cell', amount_call: 'ph-last-payment-cell ph-amount-collect-cell', visit_status: 'ph-last-payment-cell ph-visit-status-cell', visit_frequency: 'ph-money-cell', promise: 'ph-last-payment-cell', office: 'ph-office-cell' }}
              virtualization={data.items.length >= 100 ? { estimateSize: 64, overscan: 8 } : undefined}
            />
          </>}

          {(state === 'error' || state === 'forbidden' || state === 'unauthorized' || state === 'unavailable') && <PhRequestState
            state={state}
            message={errorMessage}
            basePath={basePath}
            onRetry={() => setReload((current) => current + 1)}
          />}

        </div>
      </section>
      <Dialog open={assignmentOpen} onOpenChange={setAssignmentOpen}>
        <DialogContent className="ph-pic-dialog">
          <DialogHeader>
            <DialogTitle>Mapping PIC penagihan</DialogTitle>
            <DialogDescription>
              Pilih pegawai aktif untuk {countFormatter.format(selectedAccounts.length)} rekening di {mappingOfficeCode} · {mappingOfficeName}.
            </DialogDescription>
          </DialogHeader>
          <div className="ph-pic-dialog-summary">
            <span>Snapshot Closing<strong>{formatSourceDate(createdFilter)}</strong></span>
            <span>Rekening dipilih<strong>{countFormatter.format(selectedAccounts.length)}</strong></span>
          </div>
          {employeesLoading && <div className="ph-pic-state" role="status"><Skeleton className="ph-loading-line" />Memuat pegawai aktif kantor…</div>}
          {!employeesLoading && employeesError && <div className="ph-pic-error" role="alert">
            <p>{employeesError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setEmployeeReload((current) => current + 1)}>Coba lagi</Button>
          </div>}
          {!employeesLoading && !employeesError && employees.length === 0 && <div className="ph-pic-state" role="status">Tidak ada pegawai aktif yang tersedia untuk kantor ini.</div>}
          {!employeesLoading && !employeesError && employees.length > 0 && <div className="collection-office-filter-field ph-pic-employee-field">
            <Label htmlFor="ph-pic-employee">Pegawai aktif</Label>
            <FilterMenuSelect
              id="ph-pic-employee"
              ariaLabel="Pilih pegawai PIC penagihan"
              value={selectedEmployeeId}
              placeholder="Pilih pegawai"
              onValueChange={setSelectedEmployeeId}
              options={[
                ...employees.map((employee) => ({
                  value: employee.employee_id,
                  label: [employee.full_name, employee.job_position, `${countFormatter.format(employee.assigned_count)} rekening`].filter(Boolean).join(' · '),
                })),
              ]}
            />
          </div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignmentOpen(false)} disabled={assignmentSaving}>Batal</Button>
            <Button type="button" onClick={saveMapping} disabled={employeesLoading || Boolean(employeesError) || !selectedEmployeeId || assignmentSaving || employees.length === 0}>
              <Save size={15} />{assignmentSaving ? 'Menyimpan…' : 'Simpan mapping'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={mappingImportOpen} onOpenChange={(open) => { if (!mappingImportSaving) setMappingImportOpen(open) }}>
        <DialogContent className="ph-pic-dialog ph-pic-import-dialog">
          <DialogHeader>
            <DialogTitle>Mapping lewat Excel</DialogTitle>
            <DialogDescription>{canExportPhMapping ? 'Unduh workbook Excel seluruh rekening pada snapshot Closing sesuai cakupan akses.' : 'Unggah workbook mapping untuk memperbarui penanggung jawab rekening pada cakupan akses Anda.'}{canManagePhMapping && canExportPhMapping ? ' Isi kolom id_peg, lalu unggah workbook kembali.' : ''}</DialogDescription>
          </DialogHeader>
          <div className="ph-pic-dialog-summary">
            <span>Snapshot Closing<strong>{formatSourceDate(createdFilter)}</strong></span>
            <span>Data ekspor<strong>Semua rekening dalam cakupan</strong></span>
          </div>
          {canExportPhMapping && <Button type="button" variant="outline" onClick={() => void downloadMappingExcel()} disabled={mappingExporting || state !== 'ready'}>
            <Download size={15} /> {mappingExporting ? 'Menyiapkan file…' : 'Unduh semua data PH (.xlsx)'}
          </Button>}
          {canManagePhMapping && <div className="collection-office-filter-field">
            <Label htmlFor="ph-pic-mapping-file">Unggah file mapping</Label>
            <Input id="ph-pic-mapping-file" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void readMappingCsv(file) }} disabled={mappingImportSaving} />
            <span className="field-hint">Format Excel (.xlsx) atau CSV UTF-8. Baris dengan id_peg kosong dilewati. Isi kolom no_rekening dan id_peg; kode_kantor terisi otomatis. Maksimal 100.000 rekening.</span>
          </div>}
          {canManagePhMapping && mappingImportFile && <div className="ph-pic-state" role="status">{mappingImportFile}{mappingImportSaving ? ` · tersimpan ${countFormatter.format(mappingImportProgress)}` : mappingImportSkipped.length > 0 ? ` · ${countFormatter.format(mappingImportProgress)} mapping tersimpan, ${countFormatter.format(mappingImportSkipped.length)} baris dilewati` : mappingImportRows.length > 0 ? ` · ${countFormatter.format(mappingImportRows.length)} mapping siap diproses` : ''}</div>}
          {canManagePhMapping && mappingImportError && <div className="ph-pic-error" role="alert">{mappingImportError}</div>}
          {canManagePhMapping && mappingImportSkipped.length > 0 && <div className="ph-pic-import-skipped" role="status">
            <div className="ph-pic-import-skipped-heading">
              <span>{countFormatter.format(mappingImportSkipped.length)} baris dilewati karena id_peg bukan pegawai aktif di kantor rekening.</span>
              <Button type="button" variant="outline" size="sm" onClick={() => downloadSkippedMappingReport(mappingImportSkipped)}><Download size={14} /> Unduh daftar</Button>
            </div>
            <ul>{mappingImportSkipped.slice(0, 100).map((item) => <li key={`${item.row_number}:${item.id_peg}`}><span>Baris {item.row_number}</span><code>{item.id_peg}</code><small>Kantor {item.office_code}</small></li>)}</ul>
            {mappingImportSkipped.length > 100 && <small className="ph-pic-import-skipped-note">100 baris pertama ditampilkan. Unduh daftar untuk melihat semuanya.</small>}
          </div>}
          {canManagePhMapping && mappingImportRows.length > 0 && <div className="ph-amount-call-notice" role="status">Mapping lama akan diperbarui mengikuti file. Pegawai yang tidak aktif atau tidak sesuai kantor akan dilewati; baris valid tetap diproses. File diproses maksimal 5.000 baris per batch.</div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMappingImportOpen(false)} disabled={mappingImportSaving}>Batal</Button>
            {canManagePhMapping && <Button type="button" onClick={() => void saveImportedMappings()} disabled={mappingImportRows.length === 0 || mappingImportSaving}>
              <Upload size={15} /> {mappingImportSaving ? 'Menyimpan…' : `Terapkan${mappingImportRows.length ? ` · ${countFormatter.format(mappingImportRows.length)}` : ''}`}
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function debtorDetailHref(account: string, closingDate: string, actualDate: string) {
  const params = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/hapus-buku/${encodeURIComponent(account)}?${params.toString()}`
}

function paymentStatusLabel(status: PhDebtor['payment_status']) {
  if (status === 'paid') return 'Sudah bayar'
  if (status === 'unpaid') return 'Belum bayar'
  return 'Belum tersedia'
}

function visitStatusLabel(status: PhDebtor['last_visit_status']) {
  if (status === 'contacted') return 'Contacted'
  if (status === 'non_contacted') return 'Non-contacted'
  return 'Belum ada'
}

function PhMobileCard({
  debtor,
  closingDate,
  actualDate,
  selectionMode,
  selected,
  selectionDisabled,
  onSelect,
}: {
  debtor: PhDebtor
  closingDate: string
  actualDate: string
  selectionMode: boolean
  selected: boolean
  selectionDisabled: boolean
  onSelect: (debtor: PhDebtor, checked: boolean) => void
}) {
  const location = [debtor.alamat, debtor.desa, debtor.kecamatan, debtor.kabupaten_kota].filter(Boolean).join(', ')
  return <article className={`ph-mobile-card${selectionMode ? ' ph-mobile-card-selectable' : ''}${selected ? ' is-selected' : ''}`}>
    <div className="ph-mobile-card-main">
      {selectionMode && <Checkbox
        className="ph-debtor-checkbox"
        checked={selected}
        disabled={selectionDisabled}
        aria-label={`Pilih rekening ${debtor.nomor_rekening}`}
        onCheckedChange={(checked) => onSelect(debtor, checked === true)}
      />}
      <Link to={debtorDetailHref(debtor.nomor_rekening, closingDate, actualDate)} className="ph-mobile-card-link">
        <div className="ph-mobile-heading">
          <div>
            <strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong>
            <span>{debtor.nomor_rekening}</span>
          </div>
          <span className="ph-mobile-branch">{debtor.kode_kantor || '—'}</span>
        </div>
        <div className="ph-mobile-meta">
          <span>{debtor.nama_kantor || `Kantor ${debtor.kode_kantor || '-'}`}</span>
          <span className="ph-mobile-team-type">{debtor.team_type === 'dpk' ? 'Tim DPK' : 'Tim Task Force'}</span>
          <span className="ph-mobile-pic">{debtor.pic_employee_name ? `PIC · ${debtor.pic_employee_name}` : 'Belum dipetakan'}</span>
          {location && <span className="ph-mobile-address" title={location}>{location}</span>}
        </div>
        <div className="ph-mobile-amounts">
          <div className="ph-mobile-balance-group"><span>Plafond<strong>{formatCurrency(debtor.plafond)}</strong></span><span>Saldo PH<strong>{formatCurrency(debtor.saldo_ph)}</strong></span></div>
          <span>Saldo closing<strong>{formatCurrency(debtor.saldo_hapus_buku)}</strong></span>
          <span className="ph-mobile-payment"><span className="ph-mobile-payment-label">Amount Collect<small>Terakhir · {formatSourceDate(debtor.last_payment?.transaction_date ?? null)}</small></span><strong>{formatCurrency(debtor.amount_call ?? null)}</strong></span>
          <span>Status bayar<strong>{paymentStatusLabel(debtor.payment_status)}</strong></span>
          <span>Status kunjungan terakhir<strong>{visitStatusLabel(debtor.last_visit_status)}{debtor.last_visit_code ? ` · ${debtor.last_visit_code}` : ''}</strong></span>
          <span>Kunjungan dalam rentang<strong>{countFormatter.format(debtor.visit_frequency || 0)} kali</strong></span>
          <span>Janji bayar terakhir<strong>{debtor.last_promise_code || 'Belum ada'}</strong></span>
        </div>
      </Link>
    </div>
  </article>
}

function PhListLoading() {
  return <div className="ph-loading" role="status" aria-label="Memuat daftar PH">
    {Array.from({ length: 7 }, (_, index) => <div className="ph-loading-row" key={index}>
      <Skeleton className="ph-loading-name" />
      <Skeleton className="ph-loading-line" />
      <Skeleton className="ph-loading-line" />
    </div>)}
  </div>
}

function PhRequestState({ state, message, basePath, onRetry }: {
  state: Exclude<LoadState, 'loading' | 'ready'>
  message: string
  basePath: string
  onRetry: () => void
}) {
  const noPermission = state === 'forbidden'
  const unauthenticated = state === 'unauthorized'
  const unavailable = state === 'unavailable'
  const Icon = noPermission || unauthenticated ? ShieldX : TriangleAlert
  const title = noPermission
    ? 'Akses Hapus Buku belum tersedia'
    : unauthenticated
      ? 'Sesi login berakhir'
      : unavailable
        ? 'Data PH lokal tidak aktif'
        : 'Daftar PH gagal dimuat'

  return <div className="ph-request-state" role="alert">
    <Icon size={20} aria-hidden="true" />
    <strong>{title}</strong>
    <p>{message || 'Coba lagi atau hubungi administrator aplikasi.'}</p>
    {unauthenticated
      ? <Button type="button" variant="outline" onClick={() => window.location.assign(`${basePath}/login`)}>Login kembali</Button>
      : !noPermission && !unavailable
        ? <Button type="button" variant="outline" onClick={onRetry}>Coba lagi</Button>
        : null}
  </div>
}
