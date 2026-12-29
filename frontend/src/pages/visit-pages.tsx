import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  FileImage,
  MapPin,
  MapPinned,
  MapPinPlus,
  Navigation,
  Plus,
  Search,
  UserRound,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { handleTableArrowKey } from '@/lib/table-keyboard-navigation'
import { Textarea } from '@/components/ui/textarea'
import { demoDebtors, formatCurrency, formatDate, formatDateTime, lineInfo, lineOrder, type CollectionActivity, type CollectionLine, type Debtor } from '@/lib/demo-data'
import { useCollectionStore } from '@/lib/collection-store'

const actionCodes = [
  { value: 'PTP', label: 'PTP · Promise to Pay' },
  { value: 'PET', label: 'PET · Pick up Promise Taken' },
  { value: 'PPK', label: 'PPK · Pick up Payment Collected' },
  { value: 'LNS', label: 'LNS · Pelunasan' },
  { value: 'RKS', label: 'RKS · Rumah Kosong' },
  { value: 'SKP', label: 'SKP · Skip' },
]
const locations = [
  { value: 'Rumah', label: 'Rumah debitur' },
  { value: 'Tempat Usaha', label: 'Tempat usaha' },
  { value: 'Kantor', label: 'Kantor bank' },
]
const peopleMet = ['Debitur', 'Ibu', 'Bapak', 'Pasangan', 'Tetangga', 'Tidak Ada']
const promiseCodes = new Set(['PTP', 'PET', 'PPK', 'LNS'])

function isCollectionLine(value: string | undefined): value is CollectionLine {
  return value === 'hapus-buku' || value === 'be' || value === 'fe' || value === 'sc'
}

function lineBadge(line: CollectionLine) {
  return <Badge variant="outline" className={`visit-line-badge visit-line-${line}`}>{lineInfo[line].label}</Badge>
}

function codeLabel(code?: string) {
  return actionCodes.find((item) => item.value === code)?.label || code || 'Belum dipilih'
}

function NotFound() {
  return <Card className="not-found-card"><CardContent><div className="empty-state-icon"><Search size={20} /></div><h2>Kunjungan tidak ditemukan</h2><p>Data kunjungan contoh tidak ada di sesi pratinjau ini.</p><Button asChild><Link to="/kredit/kunjungan">Kembali ke rekap kunjungan</Link></Button></CardContent></Card>
}

export function VisitRecapPage() {
  const { activities } = useCollectionStore()
  const [searchTerm, setSearchTerm] = useState('')
  const [lineFilter, setLineFilter] = useState('all')
  const [codeFilter, setCodeFilter] = useState('all')
  const [officeFilter, setOfficeFilter] = useState('all')
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const visits = activities.filter((activity) => activity.type === 'Kunjungan').sort((a, b) => b.date.localeCompare(a.date))
  const offices = [...new Set(visits.flatMap((activity) => {
    const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
    return debtor ? [debtor.branch] : []
  }))].sort((a, b) => a.localeCompare(b, 'id-ID'))
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase('id-ID')
  const filtered = visits.filter((activity) => {
    const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
    const lineMatches = lineFilter === 'all' || debtor?.line === lineFilter
    const codeMatches = codeFilter === 'all' || activity.actionCode === codeFilter
    const officeMatches = officeFilter === 'all' || debtor?.branch === officeFilter
    const createdDate = activity.date.slice(0, 10)
    const createdFromMatches = !createdFrom || createdDate >= createdFrom
    const createdToMatches = !createdTo || createdDate <= createdTo
    const searchMatches = !normalizedSearch || `${debtor?.name || ''} ${debtor?.account || ''} ${debtor?.branch || ''} ${activity.note} ${activity.author}`.toLocaleLowerCase('id-ID').includes(normalizedSearch)
    return lineMatches && codeMatches && officeMatches && createdFromMatches && createdToMatches && searchMatches
  })
  const uniqueAccounts = visits.flatMap((activity) => {
    const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
    return debtor ? [debtor.account] : []
  })
  const uniqueDebtors = new Set(uniqueAccounts).size
  const uniqueLines = new Set(visits.map((activity) => demoDebtors.find((debtor) => debtor.id === activity.debtorId)?.line).filter(Boolean)).size

  function selectToday() {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    setCreatedFrom(today)
    setCreatedTo(today)
  }

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to="/">Ringkasan</Link><ChevronRight size={14} /><span>Rekap kunjungan</span></div>
    <PageHeader className="history-intro visit-page-intro" eyebrow={<div className="overline"><MapPinned size={13} /> Aktivitas collection · Data contoh</div>} title="Rekap kunjungan" description="Telusuri catatan kunjungan dari seluruh lini Penagihan." actions={<Button asChild className="primary-action"><Link to="/kredit/kunjungan/new"><Plus size={16} /> Catat kunjungan</Link></Button>} />

    <div className="visit-summary-row">
      <VisitSummary icon={<MapPin size={16} />} label="Catatan kunjungan" value={String(visits.length)} />
      <VisitSummary icon={<UserRound size={16} />} label="Debitur dikunjungi" value={String(uniqueDebtors)} />
      <VisitSummary icon={<MapPinned size={16} />} label="Lini tercakup" value={`${uniqueLines} dari 4`} />
    </div>

    <Card className="panel-card visit-recap-card">
      <CardHeader className="panel-heading"><div><CardTitle>Semua kunjungan</CardTitle><CardDescription>Catatan contoh saja · belum terhubung ke API Collection</CardDescription></div><Badge variant="outline" className="demo-count-badge">SIMULASI</Badge></CardHeader>
      <CardContent className="visit-recap-content">
        <div className="visit-filter-bar">
          <div className="search-field visit-search-field"><Search size={15} /><Input aria-label="Cari kunjungan" placeholder="Cari debitur, rekening, cabang…" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} /></div>
          <FilterMenuSelect ariaLabel="Filter kantor" value={officeFilter} onValueChange={setOfficeFilter} className="visit-filter-select" options={[{ value: 'all', label: 'Semua kantor' }, ...offices.map((office) => ({ value: office, label: office }))]} />
          <FilterMenuSelect ariaLabel="Filter lini" value={lineFilter} onValueChange={setLineFilter} className="visit-filter-select" options={[{ value: 'all', label: 'Semua lini' }, ...lineOrder.map((line) => ({ value: line, label: lineInfo[line].label }))]} />
          <FilterMenuSelect ariaLabel="Filter kode tindakan" value={codeFilter} onValueChange={setCodeFilter} className="visit-filter-select" options={[{ value: 'all', label: 'Semua kode' }, ...actionCodes.map((code) => ({ value: code.value, label: code.value }))]} />
          <div className="visit-created-date-filter"><Label htmlFor="visit-created-from">Dibuat dari</Label><Input id="visit-created-from" type="date" aria-label="Tanggal dibuat mulai" value={createdFrom} max={createdTo || undefined} onChange={(event) => setCreatedFrom(event.target.value)} /></div>
          <div className="visit-created-date-filter"><Label htmlFor="visit-created-to">Sampai</Label><Input id="visit-created-to" type="date" aria-label="Tanggal dibuat sampai" value={createdTo} min={createdFrom || undefined} onChange={(event) => setCreatedTo(event.target.value)} /></div>
          <Button type="button" variant="outline" className="visit-today-filter" onClick={selectToday}><CalendarClock size={14} /> Hari ini</Button>
        </div>
        {filtered.length ? <>
          <div className="table-keyboard-scroll visit-table-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" aria-label="Tabel kunjungan. Gunakan tombol panah untuk menggeser isi tabel." tabIndex={0} onKeyDown={handleTableArrowKey}>
            <table className="visit-table"><thead><tr><th>Waktu</th><th>Debitur</th><th>Lini</th><th>Tindakan</th><th>Lokasi / ditemui</th><th>Petugas</th><th aria-label="Buka detail" /></tr></thead>
              <tbody>{filtered.map((activity) => {
                const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
                if (!debtor) return null
                return <tr key={activity.id}>
                  <td><span className="visit-table-date">{formatDateTime(activity.date)}</span></td>
                  <td><Link className="visit-debtor-link" to={`/kredit/${debtor.line}/${debtor.id}`}><strong>{debtor.name}</strong><small>{debtor.account} · {debtor.branch}</small></Link></td>
                  <td>{lineBadge(debtor.line)}</td>
                  <td><Badge variant="secondary" className="visit-code-badge">{activity.actionCode || 'Kode belum ada'}</Badge><small className="visit-cell-secondary">{activity.result}</small></td>
                  <td><span className="visit-location-cell">{activity.visitLocation || 'Belum dicatat'}<small>{activity.personMet ? `Ditemui: ${activity.personMet}` : 'Orang ditemui belum dicatat'}</small></span></td>
                  <td>{activity.author}</td>
                  <td><Button asChild variant="ghost" size="icon-sm" aria-label={`Detail kunjungan ${debtor.name}`}><Link to={`/kredit/kunjungan/${encodeURIComponent(activity.id)}`}><ArrowRight size={16} /></Link></Button></td>
                </tr>
              })}</tbody>
            </table>
          </div>
          <div className="visit-mobile-list">{filtered.map((activity) => {
            const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
            if (!debtor) return null
            return <Link className="visit-mobile-card" key={activity.id} to={`/kredit/kunjungan/${encodeURIComponent(activity.id)}`}>
              <div className="visit-mobile-card-heading"><span className="visit-card-date"><Clock3 size={13} /> {formatDateTime(activity.date)}</span>{lineBadge(debtor.line)}</div>
              <strong>{debtor.name}</strong><span className="visit-card-account">{debtor.account} · {debtor.branch}</span>
              <div className="visit-card-details"><Badge variant="secondary" className="visit-code-badge">{activity.actionCode || 'Kode belum ada'}</Badge><span>{activity.visitLocation || 'Lokasi belum dicatat'}</span></div>
              <div className="visit-card-footer"><span>{activity.author}</span><ArrowRight size={15} /></div>
            </Link>
          })}</div>
        </> : <div className="empty-state visit-empty-state"><div className="empty-state-icon"><MapPin size={20} /></div><strong>{visits.length ? 'Tidak ada kunjungan yang cocok' : 'Belum ada catatan kunjungan'}</strong><p>{visits.length ? 'Coba ubah pencarian atau filter yang dipilih.' : 'Kunjungan yang dicatat akan muncul di rekap ini.'}</p>{!visits.length && <Button asChild variant="outline"><Link to="/kredit/kunjungan/new"><Plus size={15} /> Catat kunjungan</Link></Button>}</div>}
        <div className="visit-list-footnote"><span>Menampilkan {filtered.length} dari {visits.length} catatan contoh</span><span>Pencarian dan filter berjalan lokal di pratinjau.</span></div>
      </CardContent>
    </Card>
  </div>
}

function VisitSummary({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <Card className="summary-mini visit-summary"><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}

export function VisitDetailPage() {
  const { activityId = '' } = useParams()
  const { activities } = useCollectionStore()
  const activity = activities.find((item) => item.id === activityId && item.type === 'Kunjungan')
  const debtor = activity ? demoDebtors.find((item) => item.id === activity.debtorId) : undefined
  if (!activity || !debtor) return <NotFound />
  const hasCoordinates = typeof activity.latitude === 'number' && typeof activity.longitude === 'number'

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to="/kredit/kunjungan">Rekap kunjungan</Link><ChevronRight size={14} /><span>Detail kunjungan</span></div>
    <PageHeader className="history-intro visit-page-intro" eyebrow={<div className="overline"><MapPinned size={13} /> Detail kunjungan · {activity.id}</div>} title={debtor.name} description={<>{debtor.account} <i>·</i> {debtor.branch}</>} actions={<div className="visit-intro-actions"><Button asChild variant="outline"><Link to="/kredit/kunjungan"><ArrowLeft size={15} /> Rekap kunjungan</Link></Button><Button asChild className="primary-action"><Link to={`/kredit/${debtor.line}/${debtor.id}/visit?edit=${encodeURIComponent(activity.id)}`}>Ubah catatan <ArrowRight size={15} /></Link></Button></div>} />

    <div className="visit-detail-meta"><span><CalendarClock size={15} /> {formatDateTime(activity.date)}</span>{lineBadge(debtor.line)}<Badge variant="secondary" className="visit-code-badge">{activity.actionCode || 'Kode belum dicatat'}</Badge></div>
    <div className="visit-detail-grid">
      <Card className="panel-card visit-detail-main">
        <CardHeader className="panel-heading"><div><CardTitle>Catatan kunjungan</CardTitle><CardDescription>Informasi simulasi untuk pratinjau layar.</CardDescription></div><Badge variant="outline" className="demo-count-badge">DATA CONTOH</Badge></CardHeader>
        <CardContent className="visit-detail-content">
          <div className="visit-detail-fields">
            <VisitField label="Kode tindakan" value={codeLabel(activity.actionCode)} />
            <VisitField label="Lokasi tindakan" value={activity.visitLocation || 'Belum dicatat pada data contoh'} />
            <VisitField label="Orang ditemui" value={activity.personMet || 'Belum dicatat pada data contoh'} />
            {activity.promiseAmount !== undefined && <VisitField label="Nominal janji bayar" value={formatCurrency(activity.promiseAmount)} />}
            {activity.promiseDate && <VisitField label="Tanggal janji bayar" value={formatDate(activity.promiseDate)} />}
          </div>
          <div className="visit-note-block"><span>Catatan petugas</span><p>{activity.note}</p></div>
          <div className="visit-detail-byline"><span className="owner-avatar small-owner-avatar">{activity.author.slice(0, 1)}</span><span>Dicatat oleh <strong>{activity.author}</strong></span></div>
        </CardContent>
      </Card>

      <div className="visit-detail-side">
        <Card className="panel-card visit-location-card"><CardHeader className="panel-heading"><div><CardTitle>Lokasi kunjungan</CardTitle><CardDescription>Koordinat hanya tampil bila tersedia di catatan.</CardDescription></div><MapPin size={17} className="panel-icon" /></CardHeader><CardContent>
          {hasCoordinates ? <><div className="visit-coordinate"><MapPinned size={16} /><span>{activity.latitude}, {activity.longitude}</span></div><Button asChild variant="outline" className="visit-map-button"><a href={`https://www.google.com/maps?q=${activity.latitude},${activity.longitude}`} target="_blank" rel="noreferrer">Buka peta <ArrowRight size={14} /></a></Button></> : <div className="visit-placeholder"><Navigation size={17} /><span>Lokasi belum tersedia pada data contoh ini.</span></div>}
        </CardContent></Card>
        <Card className="panel-card visit-photo-card"><CardHeader className="panel-heading"><div><CardTitle>Foto kunjungan</CardTitle><CardDescription>Lampiran contoh tidak dikirim atau disimpan.</CardDescription></div><Camera size={17} className="panel-icon" /></CardHeader><CardContent>
          {activity.photoName ? <div className="visit-photo-placeholder"><FileImage size={24} /><span>{activity.photoName}</span></div> : <div className="visit-placeholder"><FileImage size={17} /><span>Tidak ada foto pada catatan contoh.</span></div>}
        </CardContent></Card>
        <Card className="visit-related-debtor"><CardContent><div className="visit-related-icon"><UserRound size={16} /></div><div><span>Debitur</span><strong>{debtor.name}</strong><small>{debtor.account} · {debtor.daysPastDue} hari tunggakan contoh</small></div><Button asChild variant="ghost" size="icon-sm" aria-label="Buka detail debitur"><Link to={`/kredit/${debtor.line}/${debtor.id}`}><ArrowRight size={15} /></Link></Button></CardContent></Card>
      </div>
    </div>
  </div>
}

function VisitField({ label, value }: { label: string; value: string }) {
  return <div className="visit-field"><span>{label}</span><strong>{value}</strong></div>
}

export function VisitFormPage() {
  const { lineId, debtorId } = useParams()
  const [searchParams] = useSearchParams()
  const { activities, saveActivity } = useCollectionStore()
  const editId = searchParams.get('edit')
  const initial = activities.find((activity) => activity.id === editId && activity.type === 'Kunjungan')
  const validLine = isCollectionLine(lineId) ? lineId : undefined
  const routeDebtor = validLine && debtorId ? demoDebtors.find((debtor) => debtor.id === debtorId && debtor.line === validLine) : undefined
  if (debtorId && !routeDebtor) return <NotFound />
  if (editId && !initial) return <NotFound />
  const initialDebtor = routeDebtor || (initial ? demoDebtors.find((debtor) => debtor.id === initial.debtorId) : undefined)
  if (editId && !initialDebtor) return <NotFound />
  return <VisitForm key={`${initial?.id || 'new'}:${initialDebtor?.id || 'select'}`} initial={initial} initialDebtor={initialDebtor} saveActivity={saveActivity} />
}

function VisitForm({ initial, initialDebtor, saveActivity }: { initial?: CollectionActivity; initialDebtor?: Debtor; saveActivity: (activity: Omit<CollectionActivity, 'id'> & { id?: string }) => CollectionActivity }) {
  const navigate = useNavigate()
  const [debtorId, setDebtorId] = useState(initialDebtor?.id || '')
  const [actionCode, setActionCode] = useState(initial?.actionCode || '')
  const [location, setLocation] = useState(initial?.visitLocation || '')
  const [person, setPerson] = useState(initial?.personMet || '')
  const [note, setNote] = useState(initial?.note || '')
  const [promiseAmount, setPromiseAmount] = useState(initial?.promiseAmount === undefined ? '' : String(initial.promiseAmount))
  const [promiseDate, setPromiseDate] = useState(initial?.promiseDate || '')
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | undefined>(initial?.latitude !== undefined && initial.longitude !== undefined ? { latitude: initial.latitude, longitude: initial.longitude } : undefined)
  const [photoName, setPhotoName] = useState(initial?.photoName || '')
  const [locating, setLocating] = useState(false)
  const debtor = demoDebtors.find((item) => item.id === debtorId)
  const needsPromise = promiseCodes.has(actionCode)

  useEffect(() => {
    if (actionCode === 'RKS') setPerson('Tidak Ada')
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
        toast.success('Koordinat pratinjau berhasil dibaca', { description: 'Koordinat hanya tersimpan sementara di sesi halaman ini.' })
      },
      () => {
        setLocating(false)
        toast.error('Lokasi tidak dapat dibaca', { description: 'Periksa izin lokasi browser atau lanjutkan tanpa koordinat.' })
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!debtor) return
    const saved = saveActivity({
      ...(initial?.id ? { id: initial.id } : {}),
      debtorId: debtor.id,
      date: initial?.date || new Date().toISOString(),
      type: 'Kunjungan',
      result: initial?.result || 'Kunjungan dicatat (simulasi)',
      note: note.trim(),
      ...(needsPromise && promiseAmount ? { promiseAmount: Number(promiseAmount) } : {}),
      ...(needsPromise && promiseDate ? { promiseDate } : {}),
      author: initial?.author || debtor.owner,
      actionCode,
      visitLocation: location,
      personMet: person,
      ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
      ...(photoName ? { photoName } : {}),
    })
    toast.success(initial ? 'Catatan contoh diperbarui' : 'Catatan contoh ditambahkan', { description: 'Tidak ada data yang dikirim ke server.' })
    navigate(`/kredit/kunjungan/${encodeURIComponent(saved.id)}`)
  }

  const cancelHref = initialDebtor ? `/kredit/${initialDebtor.line}/${initialDebtor.id}` : '/kredit/kunjungan'

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to="/kredit/kunjungan">Rekap kunjungan</Link><ChevronRight size={14} /><span>{initial ? 'Ubah catatan kunjungan' : 'Form kunjungan'}</span></div>
    <PageHeader className="history-intro visit-page-intro" eyebrow={<div className="overline"><MapPinPlus size={13} /> Form kunjungan · Simulasi lokal</div>} title={initial ? 'Ubah catatan kunjungan' : 'Catat kunjungan'} description="Rancangan field mengacu pada halaman kunjungan lama dan masih perlu diselaraskan dengan kontrak API." actions={<Button asChild variant="outline"><Link to={cancelHref}><ArrowLeft size={15} /> Batal</Link></Button>} />

    <div className="visit-form-layout">
      <Card className="panel-card visit-form-card">
        <CardHeader className="panel-heading"><div><CardTitle>Informasi kunjungan</CardTitle><CardDescription>Isian hanya disimpan sementara pada sesi pratinjau ini.</CardDescription></div><Badge variant="outline" className="demo-count-badge">TIDAK TERKIRIM</Badge></CardHeader>
        <CardContent><form className="visit-form" onSubmit={handleSubmit}>
          <section className="visit-form-section">
            <div className="visit-form-section-title"><span>01</span><div><strong>Debitur</strong><small>Rekening yang dikunjungi</small></div></div>
            {initialDebtor ? <div className="visit-selected-debtor"><div className="visit-related-icon"><UserRound size={16} /></div><div><strong>{initialDebtor.name}</strong><span>{initialDebtor.account} · {initialDebtor.branch}</span></div>{lineBadge(initialDebtor.line)}</div> : <div className="form-field"><Label htmlFor="visit-debtor">Pilih debitur <span className="required-star">*</span></Label><Select value={debtorId} onValueChange={setDebtorId}><SelectTrigger id="visit-debtor" className="visit-form-select"><SelectValue placeholder="Pilih rekening debitur" /></SelectTrigger><SelectContent>{demoDebtors.map((item) => <SelectItem key={item.id} value={item.id}>{item.account} · {item.name} · {lineInfo[item.line].short}</SelectItem>)}</SelectContent></Select><span className="field-hint">Daftar ini berisi data contoh dari empat lini.</span></div>}
          </section>

          <section className="visit-form-section">
            <div className="visit-form-section-title"><span>02</span><div><strong>Hasil kunjungan</strong><small>Kode, lokasi, dan orang yang ditemui</small></div></div>
            <div className="visit-form-grid">
              <div className="form-field"><Label htmlFor="visit-code">Kode tindakan <span className="required-star">*</span></Label><Select value={actionCode} onValueChange={setActionCode} required><SelectTrigger id="visit-code" className="visit-form-select"><SelectValue placeholder="Pilih kode tindakan" /></SelectTrigger><SelectContent>{actionCodes.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="form-field"><Label htmlFor="visit-location">Lokasi tindakan <span className="required-star">*</span></Label><Select value={location} onValueChange={setLocation} required><SelectTrigger id="visit-location" className="visit-form-select"><SelectValue placeholder="Pilih lokasi" /></SelectTrigger><SelectContent>{locations.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="form-field"><Label htmlFor="visit-person">Orang ditemui <span className="required-star">*</span></Label><Select value={person} onValueChange={setPerson} required disabled={actionCode === 'RKS'}><SelectTrigger id="visit-person" className="visit-form-select"><SelectValue placeholder="Pilih orang yang ditemui" /></SelectTrigger><SelectContent>{peopleMet.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>{actionCode === 'RKS' && <span className="field-hint">Prototipe lama mengisi “Tidak Ada” untuk kode RKS.</span>}</div>
            </div>
          </section>

          {needsPromise && <section className="visit-form-section visit-promise-section"><div className="visit-form-section-title"><span>03</span><div><strong>Janji pembayaran</strong><small>Aturan tampil mengikuti prototipe lama, perlu validasi bisnis.</small></div></div><div className="visit-form-grid"><div className="form-field"><Label htmlFor="visit-promise-amount">Nominal janji bayar <span className="required-star">*</span></Label><div className="money-input-prefix"><span>Rp</span><Input id="visit-promise-amount" type="number" min="0" inputMode="numeric" value={promiseAmount} onChange={(event) => setPromiseAmount(event.target.value)} placeholder="0" required /></div></div><div className="form-field"><Label htmlFor="visit-promise-date">Tanggal janji bayar <span className="required-star">*</span></Label><Input id="visit-promise-date" className="visit-form-input" type="date" value={promiseDate} onChange={(event) => setPromiseDate(event.target.value)} required /></div></div></section>}

          <section className="visit-form-section">
            <div className="visit-form-section-title"><span>{needsPromise ? '04' : '03'}</span><div><strong>Catatan</strong><small>Ringkasan hasil kunjungan</small></div></div>
            <div className="form-field"><Label htmlFor="visit-note">Keterangan <span className="required-star">*</span></Label><Textarea id="visit-note" className="visit-form-textarea" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tuliskan ringkasan kunjungan…" required minLength={3} rows={4} /><span className="field-hint">Gunakan data contoh saja pada pratinjau ini.</span></div>
          </section>

          <section className="visit-form-section">
            <div className="visit-form-section-title"><span>{needsPromise ? '05' : '04'}</span><div><strong>Lokasi & foto</strong><small>Opsional pada prototipe ini</small></div></div>
            <div className="visit-location-input-row"><div className="visit-coordinate-box"><MapPinned size={16} /><span>{coordinates ? `${coordinates.latitude}, ${coordinates.longitude}` : 'Koordinat belum diambil'}</span></div><Button type="button" variant="outline" onClick={locateDevice} disabled={locating}><Navigation size={15} /> {locating ? 'Mengambil…' : coordinates ? 'Ambil ulang lokasi' : 'Ambil lokasi'}</Button></div>
            <div className="form-field visit-photo-field"><Label htmlFor="visit-photo">Foto kunjungan</Label><div className="visit-file-control"><Input id="visit-photo" type="file" accept="image/*" capture="environment" onChange={(event) => setPhotoName(event.target.files?.[0]?.name || '')} /><span className="field-hint">File tidak diunggah; pratinjau hanya mencatat nama file.</span></div>{photoName && <div className="visit-file-selected"><FileImage size={15} /><span>{photoName}</span><button type="button" onClick={() => setPhotoName('')} aria-label="Hapus pilihan foto">Hapus</button></div>}</div>
          </section>

          <div className="visit-form-meta"><span><Clock3 size={14} /> Waktu pencatatan dibuat saat simpan</span><span><UserRound size={14} /> Petugas: {debtor?.owner || 'mengikuti rekening'}</span></div>
          <div className="visit-form-actions"><Button asChild variant="outline"><Link to={cancelHref}>Batal</Link></Button><Button type="submit" className="primary-action" disabled={!debtor || !actionCode || !location || !person || !note.trim() || (needsPromise && (!promiseAmount || !promiseDate))}>{initial ? 'Simpan perubahan' : 'Simpan pratinjau'} <Check size={16} /></Button></div>
        </form></CardContent>
      </Card>

      <aside className="visit-form-aside">
        <Card className="panel-card visit-context-card"><CardHeader className="panel-heading"><div><CardTitle>Konteks rekening</CardTitle><CardDescription>Informasi contoh</CardDescription></div><UserRound size={17} className="panel-icon" /></CardHeader><CardContent>{debtor ? <><div className="visit-context-person"><strong>{debtor.name}</strong><span>{debtor.account}</span><span>{debtor.branch}</span></div><div className="visit-context-stats"><div><span>Tunggakan contoh</span><strong>{debtor.daysPastDue} hari</strong></div><div><span>Saldo contoh</span><strong>{formatCurrency(debtor.balance)}</strong></div></div>{lineBadge(debtor.line)}</> : <div className="visit-placeholder"><UserRound size={17} /><span>Pilih rekening untuk melihat konteks.</span></div>}</CardContent></Card>
        <div className="visit-form-disclaimer"><MapPinPlus size={16} /><div><strong>Pratinjau saja</strong><p>Catatan ini tidak dikirim ke server dan hilang setelah halaman dimuat ulang. Aturan kode tindakan, lokasi, GPS, foto, dan janji bayar harus dikonfirmasi sebelum integrasi.</p></div></div>
      </aside>
    </div>
  </div>
}
