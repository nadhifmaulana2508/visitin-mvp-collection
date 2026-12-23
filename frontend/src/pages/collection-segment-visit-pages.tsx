import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  FileImage,
  MapPin,
  MapPinned,
  MapPinPlus,
  Navigation,
  Plus,
  Search,
  SwitchCamera,
  Upload,
  UserRound,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { PageHeader } from '@/components/page-header'
import { Label } from '@/components/ui/label'
import { Select, SelectContent as SelectContentBase, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { appContext } from '@/lib/app-context'
import { createCreditVisit, CreditVisitApiError, loadCreditVisitActionCatalog, loadCreditVisitHistory, type CreditVisit, type CreditVisitAction, type CreditVisitHistoryResponse, type CreateCreditVisitInput, type CreditVisitPersonOption } from '@/lib/collection-credit-visit-api'
import { CollectionSegmentApiError, loadCollectionSegmentDetail, type CollectionAccount, type CollectionSegment } from '@/lib/collection-segment-api'
import { compressPhoto, isSupportedVisitPhoto, maxVisitSourcePhotoBytes } from '@/lib/visit-photo'

type RequestState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable' | 'not-found'

const countFormatter = new Intl.NumberFormat('id-ID')
const integerAmountFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const promiseCodes = new Set(['PTP', 'PET', 'PPK', 'LNS', 'RES'])
const actionTypes: Array<{ value: CreateCreditVisitInput['jenis_tindakan']; label: string }> = [
  { value: 'KUNJUNGAN', label: 'Kunjungan' },
  { value: 'TELEPON', label: 'Telepon' },
  { value: 'LAINNYA', label: 'Lainnya' },
]
const locations = ['Rumah', 'Tempat Usaha', 'Kantor']
const selectCollisionPadding = { top: 150, right: 12, bottom: 12, left: 12 }
const SelectContent = (props: ComponentProps<typeof SelectContentBase>) => <SelectContentBase collisionPadding={selectCollisionPadding} {...props} />

function segmentValue(value: string | undefined): CollectionSegment | null {
  const normalized = (value || '').toUpperCase()
  return normalized === 'BE' || normalized === 'FE' || normalized === 'SC' ? normalized : null
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function yesterday() {
  const date = new Date()
  date.setDate(date.getDate() - 1)
  return localDate(date)
}

function defaultClosingDate() {
  const actual = new Date(`${yesterday()}T00:00:00`)
  return localDate(new Date(actual.getFullYear(), actual.getMonth(), 0))
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Data tidak tersedia'
  const parts = value.slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some((part) => !part)) return value
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(parts[0], parts[1] - 1, parts[2]))
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return 'Waktu tidak tersedia'
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatCurrency(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return 'Data tidak tersedia'
  const amount = Number(value)
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)
    : 'Data tidak tersedia'
}

function formatAmountInput(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits ? integerAmountFormatter.format(BigInt(digits)) : ''
}

function amountDigits(value: string) {
  return value.replace(/\D/g, '')
}

function accountPath(segment: CollectionSegment, office: string, account: string) {
  return `/collection/${segment.toLowerCase()}/${encodeURIComponent(office)}/${encodeURIComponent(account)}`
}

function withQuery(path: string, params: URLSearchParams) {
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

function rangeParams(searchParams: URLSearchParams) {
  const params = new URLSearchParams(searchParams)
  const actualDate = params.get('actual_date') || yesterday()
  params.set('actual_date', actualDate)
  params.set('closing_date', params.get('closing_date') || defaultClosingDate())
  params.set('hitung_berdasarkan', 'baki_debet')
  return params
}

function errorState(error: unknown): { state: RequestState; message: string } {
  const status = error instanceof CollectionSegmentApiError || error instanceof CreditVisitApiError ? error.status : undefined
  const state = status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : status === 404 ? 'not-found' : status === 503 ? 'unavailable' : 'error'
  return { state, message: error instanceof Error ? error.message : 'Permintaan kunjungan kredit gagal.' }
}

function stateTitle(state: RequestState) {
  if (state === 'unauthorized') return 'Sesi login berakhir'
  if (state === 'forbidden') return 'Akses kunjungan ditolak'
  if (state === 'not-found') return 'Data rekening tidak tersedia'
  if (state === 'unavailable') return 'Data kunjungan belum tersedia'
  return 'Data gagal dimuat'
}

function RequestStateCard({ state, message, fallback }: { state: RequestState; message: string; fallback: string }) {
  return <Card className="ph-request-card"><CardContent className="ph-request-state" role="alert"><Search size={20} /><strong>{stateTitle(state)}</strong><p>{message || fallback}</p></CardContent></Card>
}

function useSegmentAccount(segment: CollectionSegment | null, office: string, account: string, closingDate: string, actualDate: string, basis: string) {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [item, setItem] = useState<CollectionAccount | null>(null)
  const [state, setState] = useState<RequestState>('loading')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!segment) {
      setState('error')
      setMessage('Pilih BE, FE, atau SC dari menu Collection.')
      return
    }
    const controller = new AbortController()
    setState('loading')
    setMessage('')
    loadCollectionSegmentDetail(basePath, segment, office, account, new URLSearchParams({ closing_date: closingDate, actual_date: actualDate, hitung_berdasarkan: basis }), controller.signal)
      .then((result) => { setItem(result.item); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = errorState(error)
        setState(mapped.state)
        setMessage(mapped.message)
      })
    return () => controller.abort()
  }, [basePath, segment, office, account, closingDate, actualDate, basis])

  return { basePath, item, state, message }
}

function CreditAccountSummary({ item, segment, closingDate, actualDate }: { item: CollectionAccount; segment: CollectionSegment; closingDate: string; actualDate: string }) {
  return <Card className="panel-card credit-visit-account-card">
    <CardHeader className="panel-heading"><div><CardTitle>Informasi rekening</CardTitle><CardDescription>{segment} · Closing {formatDate(closingDate)} · Actual {formatDate(actualDate)}</CardDescription></div><MapPin size={17} className="panel-icon" /></CardHeader>
    <CardContent className="credit-visit-account-fields">
      <Field label="Nama debitur" value={item.nama_nasabah} />
      <Field label="Nomor rekening" value={item.no_rekening} />
      <Field label="Kantor" value={item.nama_kantor || item.kode_kantor} />
      <Field label="AO" value={item.nama_ao || item.kode_ao} />
      <Field label="Baki debet actual" value={formatCurrency(item.nominal_actual)} />
      <Field label="Kewajiban angsuran pokok" value={formatCurrency(item.kewajiban_angsuran_pokok)} />
      <Field label="Kewajiban angsuran bunga" value={formatCurrency(item.kewajiban_angsuran_bunga)} />
      <Field label="Kolektibilitas" value={item.kolektibilitas} />
      <Field label="Tunggakan pokok" value={formatCurrency(item.tunggakan_pokok)} />
      <Field label="Tunggakan bunga" value={formatCurrency(item.tunggakan_bunga)} />
      <Field label="Hari menunggak actual" value={item.hari_menunggak_actual === null ? null : `${item.hari_menunggak_actual} hari`} />
      <Field label="Hari menunggak pokok" value={item.hari_menunggak_pokok === null ? null : `${item.hari_menunggak_pokok} hari`} />
      <Field label="Hari menunggak bunga" value={item.hari_menunggak_bunga === null ? null : `${item.hari_menunggak_bunga} hari`} />
      <div className="ph-visit-note credit-visit-account-address"><span>Alamat</span><p>{item.alamat || 'Alamat belum tersedia'}</p></div>
    </CardContent>
  </Card>
}

function CreditVisitMobileAccount({ item, segment }: { item: CollectionAccount; segment: CollectionSegment }) {
  const daysPastDue = item.hari_menunggak_actual === null ? null : `${item.hari_menunggak_actual} hari`
  return <Card className="panel-card credit-visit-mobile-account">
    <CardContent>
      <div className="credit-visit-mobile-account-heading">
        <span>Rekening {segment}</span>
        <strong>{item.nama_nasabah || 'Nama tidak tersedia'}</strong>
        <small>{item.no_rekening || 'Nomor rekening tidak tersedia'} · {item.nama_kantor || `Kantor ${item.kode_kantor || '—'}`}</small>
      </div>
      <div className="credit-visit-mobile-account-grid">
        <Field label="Baki debet actual" value={formatCurrency(item.nominal_actual)} />
        <Field label="Hari menunggak" value={daysPastDue} />
        <Field label="Kolektibilitas" value={item.kolektibilitas} />
        <Field label="Angsuran pokok" value={formatCurrency(item.kewajiban_angsuran_pokok)} />
        <Field label="Angsuran bunga" value={formatCurrency(item.kewajiban_angsuran_bunga)} />
      </div>
    </CardContent>
  </Card>
}

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <div className="ph-visit-field"><span>{label}</span><strong>{value === null || value === undefined || value === '' ? 'Data tidak tersedia' : value}</strong></div>
}

export function CollectionSegmentVisitCreatePage() {
  const { lineId = '', kodeKantor = '', noRekening = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const segment = segmentValue(lineId)
  const params = rangeParams(searchParams)
  const closingDate = params.get('closing_date') || defaultClosingDate()
  const actualDate = params.get('actual_date') || yesterday()
  const basis = 'baki_debet'
  const { basePath, item, state, message } = useSegmentAccount(segment, kodeKantor, noRekening, closingDate, actualDate, basis)
  const [catalog, setCatalog] = useState<CreditVisitAction[]>([])
  const [peopleMet, setPeopleMet] = useState<CreditVisitPersonOption[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [actionCode, setActionCode] = useState('')
  const [actionType, setActionType] = useState<CreateCreditVisitInput['jenis_tindakan']>('KUNJUNGAN')
  const [location, setLocation] = useState('')
  const [person, setPerson] = useState('')
  const [note, setNote] = useState('')
  const [promiseAmount, setPromiseAmount] = useState('')
  const [promiseDate, setPromiseDate] = useState('')
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number }>()
  const [photoName, setPhotoName] = useState('')
  const [photoSize, setPhotoSize] = useState(0)
  const [photoData, setPhotoData] = useState('')
  const [photoMimeType, setPhotoMimeType] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraSwitching, setCameraSwitching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraOpenRef = useRef(false)
  const cameraSessionRef = useRef(0)
  const baseAccountPath = segment ? accountPath(segment, kodeKantor, noRekening) : '/collection'
  const detailHref = withQuery(baseAccountPath, params)
  const historyHref = withQuery(`${baseAccountPath}/riwayat`, params)
  const needsPromise = promiseCodes.has(actionCode)
  const promiseAmountValue = amountDigits(promiseAmount)

  useEffect(() => {
    if (!segment) return
    const controller = new AbortController()
    loadCreditVisitActionCatalog(basePath, segment, controller.signal)
      .then((response) => {
        setCatalog(response.items)
        setPeopleMet(response.people_met)
        setCatalogError(response.items.length ? '' : 'Katalog tindakan belum memiliki pilihan aktif.')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setCatalogError(error instanceof Error ? error.message : 'Katalog tindakan gagal dimuat.')
      })
      .finally(() => { if (!controller.signal.aborted) setCatalogLoading(false) })
    return () => controller.abort()
  }, [basePath, segment])

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream
  }, [cameraStream, cameraOpen])

  useEffect(() => () => cameraStream?.getTracks().forEach((track) => track.stop()), [cameraStream])
  useEffect(() => () => { cameraOpenRef.current = false; cameraSessionRef.current += 1 }, [])

  useEffect(() => {
    if (actionCode === 'RKS') setPerson('Tidak Ada')
    else if (person === 'Tidak Ada') setPerson('')
    if (!promiseCodes.has(actionCode)) {
      setPromiseAmount('')
      setPromiseDate('')
    }
  }, [actionCode])

  function locateDevice() {
    if (!navigator.geolocation) {
      toast.error('Browser ini tidak menyediakan lokasi perangkat.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({ latitude: Number(position.coords.latitude.toFixed(6)), longitude: Number(position.coords.longitude.toFixed(6)) })
        setLocating(false)
      },
      () => { setLocating(false); toast.error('Lokasi tidak dapat dibaca', { description: 'Periksa izin lokasi browser atau lanjutkan tanpa koordinat.' }) },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  }

  async function handlePhotoChange(file?: File) {
    setPhotoError('')
    if (!file) {
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      setPhotoProcessing(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
      return
    }
    if (!isSupportedVisitPhoto(file)) {
      setPhotoError('Pilih foto JPG, PNG, WebP, HEIC, atau HEIF.')
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      return
    }
    if (file.size > maxVisitSourcePhotoBytes) {
      setPhotoError('Ukuran foto asli maksimal 10 MB.')
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      return
    }
    setPhotoName('')
    setPhotoSize(0)
    setPhotoData('')
    setPhotoMimeType('')
    setPhotoProcessing(true)
    try {
      const compressed = await compressPhoto(file)
      setPhotoName(`${file.name.replace(/\.[^.]+$/, '') || `kunjungan-${Date.now()}`}.${compressed.mimeType.split('/')[1]}`)
      setPhotoSize(compressed.blob.size)
      setPhotoData(compressed.dataUrl)
      setPhotoMimeType(compressed.mimeType)
    } catch (error) {
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      setPhotoError(error instanceof Error ? error.message : 'Foto tidak dapat diproses.')
    } finally {
      setPhotoProcessing(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  async function openCamera() {
    setCameraError('')
    setCameraSwitching(false)
    const cameraSession = ++cameraSessionRef.current
    cameraOpenRef.current = true
    setCameraOpen(true)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Akses kamera tidak tersedia. Pilih foto dari perangkat sebagai gantinya.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraFacingMode(stream.getVideoTracks()[0]?.getSettings().facingMode === 'user' ? 'user' : 'environment')
      setCameraStream(stream)
    } catch {
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) return
      setCameraError('Kamera tidak dapat dibuka. Periksa izin kamera atau pilih foto dari perangkat.')
    }
  }

  function closeCamera() {
    cameraOpenRef.current = false
    cameraSessionRef.current += 1
    setCameraSwitching(false)
    cameraStream?.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    setCameraOpen(false)
  }

  async function switchCamera() {
    if (!cameraStream || cameraSwitching || !navigator.mediaDevices?.getUserMedia) return
    const cameraSession = cameraSessionRef.current
    const previousMode = cameraFacingMode
    const nextMode = previousMode === 'environment' ? 'user' : 'environment'
    setCameraSwitching(true)
    setCameraError('')
    cameraStream.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextMode } }, audio: false })
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraFacingMode(nextMode)
      setCameraStream(stream)
    } catch {
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) return
      setCameraError(`Kamera ${nextMode === 'user' ? 'depan' : 'belakang'} tidak tersedia. Kamera sebelumnya dipulihkan.`)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: previousMode } }, audio: false })
        if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        setCameraStream(stream)
      } catch {
        if (cameraOpenRef.current && cameraSession === cameraSessionRef.current) {
          setCameraError('Kamera tidak dapat dipulihkan. Tutup lalu buka kamera kembali.')
        }
      }
    } finally {
      if (cameraSession === cameraSessionRef.current) setCameraSwitching(false)
    }
  }

  async function capturePhoto() {
    const video = videoRef.current
    if (!video || video.videoWidth < 1 || video.videoHeight < 1) {
      setCameraError('Kamera belum siap. Coba lagi sebentar.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Foto tidak dapat diproses di browser ini.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(async (blob) => {
      if (!blob) {
        setCameraError('Foto tidak dapat diproses. Coba ambil ulang.')
        return
      }
      await handlePhotoChange(new File([blob], `kunjungan-${Date.now()}.webp`, { type: 'image/webp' }))
      closeCamera()
    }, 'image/webp', 0.9)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!segment || !item || saving) return
    if (needsPromise && (!promiseAmountValue || !promiseDate)) {
      toast.error('Janji bayar belum lengkap', { description: 'Isi nominal dan tanggal janji bayar.' })
      return
    }
    setSaving(true)
    try {
      await createCreditVisit(basePath, {
        segment,
        kode_kantor: kodeKantor,
        no_rekening: noRekening,
        closing_date: closingDate,
        actual_date: actualDate,
        jenis_tindakan: actionType,
        kode_tindakan: actionCode,
        lokasi_tindakan: location,
        orang_ditemui: person,
        keterangan: note.trim(),
        ...(needsPromise ? { nominal_janji: promiseAmountValue, tanggal_janji: promiseDate } : {}),
        ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
        ...(photoData ? { foto_base64: photoData, foto_mime_type: photoMimeType } : {}),
      })
      toast.success('Kunjungan tersimpan', { description: 'Catatan sudah ditambahkan ke riwayat rekening ini.' })
      navigate(historyHref)
    } catch (error) {
      toast.error('Kunjungan gagal disimpan', { description: error instanceof Error ? error.message : 'Periksa koneksi lalu coba lagi.' })
    } finally {
      setSaving(false)
    }
  }

  if (state === 'loading') return <div className="ph-page-state" role="status"><span className="ph-loading-pulse" /><span>Memuat detail rekening…</span></div>
  if (state !== 'ready' || !item || !segment) return <div className="page-stack"><RequestStateCard state={state} message={message} fallback="Detail rekening kredit gagal dimuat." /><Button asChild variant="outline"><Link to={segment ? `/collection/${segment.toLowerCase()}` : '/collection'}><ArrowLeft size={15} /> Kembali ke daftar</Link></Button></div>

  return <div className="page-stack collection-segment-visit-page">
    <div className="breadcrumbs"><Link to={`/collection/${segment.toLowerCase()}`}>{segment} · Collection</Link><ChevronRight size={14} /><Link to={detailHref}>{item.nama_nasabah || item.no_rekening}</Link><ChevronRight size={14} /><span>Catat kunjungan</span></div>
    <PageHeader className="history-intro ph-detail-intro" eyebrow={<div className="overline"><MapPinPlus size={13} /> Kunjungan kredit · {segment}</div>} title="Catat kunjungan" description={`${item.nama_nasabah || 'Nama tidak tersedia'} · ${item.no_rekening}`} actions={<Button asChild variant="outline"><Link to={detailHref}><ArrowLeft size={15} /> Batal</Link></Button>} />
    <CreditVisitMobileAccount item={item} segment={segment} />
    <Tabs defaultValue="form" className="ph-visit-create-tabs collection-credit-visit-tabs">
      <TabsList className="ph-visit-create-tab-list" aria-label="Form dan informasi rekening">
        <TabsTrigger value="form">Catat kunjungan</TabsTrigger>
        <TabsTrigger value="account">Informasi rekening</TabsTrigger>
      </TabsList>
      <TabsContent value="form" className="ph-visit-create-tab-content">
    <div className="ph-visit-form-layout">
      <Card className="panel-card ph-visit-form-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil dan tindak lanjut</CardTitle><CardDescription>Catatan kunjungan akan ditautkan ke rekening kredit ini.</CardDescription></div></CardHeader>
        <CardContent><form className="ph-visit-form" onSubmit={handleSubmit}>
          <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>01</span><div><strong>Hasil kunjungan</strong><small>Pilih jenis tindakan, hasil, lokasi, dan orang yang ditemui.</small></div></div>
            <div className="ph-visit-form-grid">
              <div className="form-field"><Label htmlFor="credit-visit-type">Jenis tindakan <span className="required-star">*</span></Label><Select value={actionType} onValueChange={(value) => setActionType(value as CreateCreditVisitInput['jenis_tindakan'])}><SelectTrigger id="credit-visit-type"><SelectValue /></SelectTrigger><SelectContent>{actionTypes.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="form-field"><Label htmlFor="credit-visit-action">Kode tindakan <span className="required-star">*</span></Label><Select value={actionCode} onValueChange={setActionCode} disabled={catalogLoading || !!catalogError}><SelectTrigger id="credit-visit-action"><SelectValue placeholder={catalogLoading ? 'Memuat katalog tindakan…' : 'Pilih hasil kunjungan'} /></SelectTrigger><SelectContent><SelectGroup><SelectLabel>Debitur ditemui</SelectLabel>{catalog.filter((action) => action.status_kunjungan === 'contacted').map((action) => <SelectItem key={action.kode_tindakan} value={action.kode_tindakan}>{action.kode_tindakan} · {action.nama_tindakan}</SelectItem>)}</SelectGroup><SelectGroup><SelectLabel>Debitur tidak ditemui</SelectLabel>{catalog.filter((action) => action.status_kunjungan === 'non_contacted').map((action) => <SelectItem key={action.kode_tindakan} value={action.kode_tindakan}>{action.kode_tindakan} · {action.nama_tindakan}</SelectItem>)}</SelectGroup></SelectContent></Select>{catalogError && <span className="field-error" role="alert">{catalogError}</span>}</div>
              <div className="form-field"><Label htmlFor="credit-visit-location">Lokasi tindakan <span className="required-star">*</span></Label><Select value={location} onValueChange={setLocation}><SelectTrigger id="credit-visit-location"><SelectValue placeholder="Pilih lokasi" /></SelectTrigger><SelectContent>{locations.map((value) => <SelectItem key={value} value={value}>{value === 'Rumah' ? 'Rumah debitur' : value === 'Kantor' ? 'Kantor bank' : value}</SelectItem>)}</SelectContent></Select></div>
              <div className="form-field"><Label htmlFor="credit-visit-person">Orang ditemui <span className="required-star">*</span></Label><Select value={person} onValueChange={setPerson} disabled={actionCode === 'RKS' || catalogLoading || !!catalogError}><SelectTrigger id="credit-visit-person"><SelectValue placeholder="Pilih orang yang ditemui" /></SelectTrigger><SelectContent>{peopleMet.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select>{actionCode === 'RKS' ? <span className="field-hint">Rumah kosong mengisi orang ditemui sebagai “Tidak Ada”.</span> : peopleMet.find((option) => option.value === person)?.hint && <span className="field-hint">{peopleMet.find((option) => option.value === person)?.hint}</span>}</div>
            </div>
          </section>
          {needsPromise && <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>02</span><div><strong>Janji bayar</strong><small>Lengkapi nominal dan tanggal janji bayar.</small></div></div><div className="ph-visit-form-grid"><div className="form-field"><Label htmlFor="credit-visit-promise-amount">Nominal janji bayar <span className="required-star">*</span></Label><div className="money-input-prefix"><span>Rp</span><Input id="credit-visit-promise-amount" type="text" inputMode="numeric" autoComplete="off" maxLength={24} value={promiseAmount} onChange={(event) => setPromiseAmount(formatAmountInput(event.target.value))} required /></div></div><div className="form-field"><Label htmlFor="credit-visit-promise-date">Tanggal janji bayar <span className="required-star">*</span></Label><Input id="credit-visit-promise-date" type="date" value={promiseDate} onChange={(event) => setPromiseDate(event.target.value)} required /></div></div></section>}
          <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>{needsPromise ? '03' : '02'}</span><div><strong>Catatan</strong><small>Ringkasan hasil di lapangan.</small></div></div><div className="form-field"><Label htmlFor="credit-visit-note">Keterangan <span className="required-star">*</span></Label><Textarea id="credit-visit-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tuliskan hasil kunjungan…" required minLength={3} rows={4} /></div></section>
          <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>{needsPromise ? '04' : '03'}</span><div><strong>Lokasi dan foto</strong><small>Opsional; koordinat hanya dibaca setelah tombol ditekan.</small></div></div>
            <div className="ph-visit-location-row"><div className="ph-visit-coordinate-box"><MapPinned size={16} /><span>{coordinates ? `${coordinates.latitude}, ${coordinates.longitude}` : 'Koordinat belum diambil'}</span></div><Button type="button" variant="outline" onClick={locateDevice} disabled={locating}><Navigation size={15} /> {locating ? 'Mengambil…' : coordinates ? 'Ambil ulang lokasi' : 'Ambil lokasi'}</Button></div>
            <div className="form-field"><Label>Foto kunjungan</Label><div className="ph-visit-photo-actions"><Button type="button" variant="outline" onClick={() => void openCamera()} disabled={photoProcessing}><Camera size={15} /> Ambil foto</Button><Button type="button" variant="outline" onClick={() => photoInputRef.current?.click()} disabled={photoProcessing}><Upload size={15} /> Pilih foto</Button><Input ref={photoInputRef} id="credit-visit-photo-upload" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" aria-label="Pilih foto dari perangkat" onChange={(event) => void handlePhotoChange(event.target.files?.[0])} /></div><span className="field-hint">{photoProcessing ? 'Mengompres foto…' : 'Foto JPG/PNG/WebP/HEIC/HEIF maks. 10 MB; otomatis dikompres ke format yang didukung di bawah 1 MB.'}</span>{photoError && <span className="field-error" role="alert">{photoError}</span>}{photoData && <div className="ph-visit-photo-preview-wrap"><img className="ph-visit-photo-preview" src={photoData} alt={`Pratinjau foto kunjungan ${item.nama_nasabah || item.no_rekening}`} /><div className="ph-visit-photo-selected"><FileImage size={15} /><span>{photoName} · {Math.ceil(photoSize / 1024)} KB</span><Button type="button" variant="ghost" size="sm" onClick={() => void handlePhotoChange()}>Hapus foto</Button></div></div>}</div>
          </section>
          <div className="ph-visit-form-actions"><span><UserRound size={14} /> Petugas: {appContext?.user?.name || 'Pengguna aktif'}</span><div><Button asChild variant="outline"><Link to={detailHref}>Batal</Link></Button><Button type="submit" className="primary-action" disabled={saving || photoProcessing || catalogLoading || !!catalogError || !actionCode || !location || !person || !note.trim() || (needsPromise && (!promiseAmountValue || !promiseDate))}>{saving ? 'Menyimpan…' : 'Simpan kunjungan'} <Check size={15} /></Button></div></div>
        </form></CardContent>
      </Card>
      <aside className="ph-visit-form-aside"><CreditAccountSummary item={item} segment={segment} closingDate={closingDate} actualDate={actualDate} /></aside>
    </div>
      </TabsContent>
      <TabsContent value="account" className="ph-visit-create-tab-content ph-visit-account-tab">
        <CreditAccountSummary item={item} segment={segment} closingDate={closingDate} actualDate={actualDate} />
      </TabsContent>
    </Tabs>
    <Dialog open={cameraOpen} onOpenChange={(open) => { if (!open) closeCamera() }}><DialogContent className="ph-camera-dialog"><DialogHeader><DialogTitle>Ambil foto kunjungan</DialogTitle><DialogDescription>Foto dikirim ke Visitin saat kunjungan disimpan.</DialogDescription></DialogHeader>{cameraStream ? <video ref={videoRef} className="ph-camera-preview" autoPlay playsInline muted aria-label="Pratinjau kamera" /> : <div className="ph-camera-state" role="status"><Camera size={20} /><span>{cameraError || 'Menunggu kamera dibuka…'}</span></div>}{cameraError && cameraStream && <p className="field-error" role="alert">{cameraError}</p>}<DialogFooter><Button type="button" variant="outline" onClick={closeCamera}>Batal</Button><Button type="button" variant="outline" onClick={() => void switchCamera()} disabled={!cameraStream || cameraSwitching} aria-label={`Gunakan kamera ${cameraFacingMode === 'environment' ? 'depan' : 'belakang'}`}><SwitchCamera size={16} /><span>{cameraSwitching ? 'Mengganti…' : cameraFacingMode === 'environment' ? 'Depan' : 'Belakang'}</span></Button><Button type="button" onClick={() => void capturePhoto()} disabled={!cameraStream || cameraSwitching}><Camera size={15} /> Ambil foto</Button></DialogFooter></DialogContent></Dialog>
  </div>
}

export function CollectionSegmentVisitHistoryPage() {
  const { lineId = '', kodeKantor = '', noRekening = '' } = useParams()
  const [searchParams] = useSearchParams()
  const segment = segmentValue(lineId)
  const params = rangeParams(searchParams)
  const closingDate = params.get('closing_date') || defaultClosingDate()
  const actualDate = params.get('actual_date') || yesterday()
  const basis = 'baki_debet'
  const { basePath, item, state: accountState, message: accountMessage } = useSegmentAccount(segment, kodeKantor, noRekening, closingDate, actualDate, basis)
  const [data, setData] = useState<CreditVisitHistoryResponse | null>(null)
  const [historyState, setHistoryState] = useState<RequestState>('loading')
  const [historyMessage, setHistoryMessage] = useState('')
  const [page, setPage] = useState(1)
  const perPage = 25
  const baseAccountPath = segment ? accountPath(segment, kodeKantor, noRekening) : '/collection'
  const detailHref = withQuery(baseAccountPath, params)
  const createHref = withQuery(`${baseAccountPath}/kunjungan/new`, params)

  useEffect(() => {
    if (!segment) return
    const controller = new AbortController()
    setHistoryState('loading')
    setHistoryMessage('')
    loadCreditVisitHistory(basePath, {
      segment,
      kode_kantor: kodeKantor,
      no_rekening: noRekening,
      closing_date: closingDate,
      actual_date: actualDate,
      page,
      per_page: perPage,
    }, controller.signal)
      .then((result) => { setData(result); setHistoryState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = errorState(error)
        setHistoryState(mapped.state)
        setHistoryMessage(mapped.message)
      })
    return () => controller.abort()
  }, [basePath, segment, kodeKantor, noRekening, closingDate, actualDate, page])

  if (accountState === 'loading' || historyState === 'loading') return <div className="ph-page-state" role="status"><span className="ph-loading-pulse" /><span>Memuat riwayat kunjungan…</span></div>
  if (accountState !== 'ready' || !item || !segment) return <div className="page-stack"><RequestStateCard state={accountState} message={accountMessage} fallback="Detail rekening kredit gagal dimuat." /><Button asChild variant="outline"><Link to={segment ? `/collection/${segment.toLowerCase()}` : '/collection'}><ArrowLeft size={15} /> Kembali ke daftar</Link></Button></div>
  if (historyState !== 'ready' || !data) return <div className="page-stack"><RequestStateCard state={historyState} message={historyMessage} fallback="Riwayat kunjungan gagal dimuat." /><Button asChild variant="outline"><Link to={detailHref}><ArrowLeft size={15} /> Detail rekening</Link></Button></div>

  const pagination = data.pagination
  const pageVisitHref = (visit: CreditVisit) => `/collection/kredit/kunjungan/${encodeURIComponent(visit.id)}?return_to=${encodeURIComponent(withQuery(`${baseAccountPath}/riwayat`, params))}`

  return <div className="page-stack collection-segment-visit-page">
    <div className="breadcrumbs"><Link to={`/collection/${segment.toLowerCase()}`}>{segment} · Collection</Link><ChevronRight size={14} /><Link to={detailHref}>{item.nama_nasabah || item.no_rekening}</Link><ChevronRight size={14} /><span>Riwayat kunjungan</span></div>
    <PageHeader className="history-intro ph-detail-intro" eyebrow={<div className="overline">Riwayat kunjungan kredit · {segment}</div>} title={item.nama_nasabah || 'Nama tidak tersedia'} description={`${item.no_rekening} · ${item.nama_kantor || `Kantor ${item.kode_kantor || kodeKantor}`}`} actions={<div className="ph-detail-actions"><Button asChild variant="outline"><Link to={detailHref}><ArrowLeft size={15} /> Detail rekening</Link></Button><Button asChild className="primary-action"><Link to={createHref}><Plus size={15} /> Catat kunjungan</Link></Button></div>} />
      <Card className="panel-card ph-visit-history-card"><CardHeader className="panel-heading"><div><CardTitle>Riwayat kunjungan</CardTitle><CardDescription>Catatan kunjungan yang dapat Anda lihat untuk rekening ini.</CardDescription></div><Badge variant="outline">{countFormatter.format(pagination.total_rows)} catatan</Badge></CardHeader><CardContent>
      {data.items.length ? <div className="ph-visit-history-list">{data.items.map((visit) => <Link to={pageVisitHref(visit)} className="ph-visit-history-row" key={visit.id}><span className="ph-visit-history-icon"><MapPin size={16} /></span><span className="ph-visit-history-main"><strong>{visit.action_code || visit.action_type || 'Kunjungan'}</strong><span>{visit.note || 'Tidak ada keterangan.'}</span><small>{visit.author_id || 'Petugas'} · {visit.location || 'Lokasi tidak tersedia'} · {formatDateTime(visit.created_at)}</small></span><ArrowRight size={16} className="ph-visit-history-arrow" /></Link>)}</div> : <div className="ph-visit-empty"><MapPin size={19} /><strong>Belum ada riwayat kunjungan</strong><p>Catatan kunjungan untuk rekening ini akan tampil di sini setelah disimpan.</p><Button asChild variant="outline"><Link to={createHref}><Plus size={15} /> Catat kunjungan pertama</Link></Button></div>}
      {pagination.total_pages > 1 && <div className="ph-visit-pagination"><span>Halaman {pagination.page} dari {pagination.total_pages} · {countFormatter.format(pagination.total_rows)} kunjungan</span><div><Button variant="outline" size="sm" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}><ChevronLeft size={15} /> Sebelumnya</Button><Button variant="outline" size="sm" onClick={() => setPage((current) => current + 1)} disabled={page >= pagination.total_pages}>Berikutnya <ChevronRight size={15} /></Button></div></div>}
    </CardContent></Card>
  </div>
}
