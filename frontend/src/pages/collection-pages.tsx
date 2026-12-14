import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  FileClock,
  Info,
  MapPin,
  MapPinPlus,
  Plus,
  Search,
  ShieldAlert,
  UserRound,
  WalletCards,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { demoDebtors, formatCurrency, formatDate, formatDateTime, lineInfo, type CollectionActivity, type CollectionLine, type Debtor } from '@/lib/demo-data'
import { useCollectionStore } from '@/lib/collection-store'

const statusOptions = ['Semua status', 'Perlu tindak lanjut', 'Janji bayar', 'Dalam pemantauan', 'Selesai'] as const

function isCollectionLine(value: string | undefined): value is CollectionLine {
  return value === 'hapus-buku' || value === 'be' || value === 'fe' || value === 'sc'
}

export function CollectionListPage() {
  const { lineId = '' } = useParams()
  const [searchTerm, setSearchTerm] = useState('')
  const [status, setStatus] = useState<(typeof statusOptions)[number]>('Semua status')
  const [office, setOffice] = useState('all')
  if (!isCollectionLine(lineId)) return <NotFound />
  const config = lineInfo[lineId]
  const debtors = demoDebtors.filter((debtor) => debtor.line === lineId)
  const offices = [...new Set(debtors.map((debtor) => debtor.branch))].sort((a, b) => a.localeCompare(b, 'id-ID'))
  const filtered = debtors.filter((debtor) => {
    const matchesTerm = `${debtor.name} ${debtor.account} ${debtor.branch} ${debtor.owner}`.toLocaleLowerCase('id-ID').includes(searchTerm.toLocaleLowerCase('id-ID'))
    const matchesOffice = office === 'all' || debtor.branch === office
    return matchesTerm && matchesOffice && (status === 'Semua status' || debtor.status === status)
  })
  const open = debtors.filter((debtor) => debtor.status !== 'Selesai').length
  const needsFollowUp = debtors.filter((debtor) => debtor.status === 'Perlu tindak lanjut').length
  const totalBalance = debtors.reduce((total, debtor) => total + debtor.balance, 0)

  return (
    <div className="page-stack">
      <PageHeader
        className="collection-intro"
        eyebrow={<div className="overline"><span className={`line-symbol line-${lineId}`}>{config.short}</span> Penagihan</div>}
        title={config.label}
        description={<>{config.description}{lineId === 'fe' ? ' Debitur 180+ hari juga ditandai sebagai prioritas BE.' : ''} Seluruh isi daftar di bawah ini adalah simulasi untuk review UI.</>}
        actions={<Button asChild variant="outline" className="intro-secondary-action"><Link to="/"><ArrowLeft size={16} /> Ringkasan</Link></Button>}
      />

      <div className="collection-summary-row">
        <SummaryMini label="Debitur contoh" value={String(debtors.length).padStart(2, '0')} icon={<UserRound size={16} />} />
        <SummaryMini label="Terbuka" value={String(open).padStart(2, '0')} icon={<Activity size={16} />} />
        <SummaryMini label="Tindak lanjut" value={String(needsFollowUp).padStart(2, '0')} icon={<Clock3 size={16} />} />
        <SummaryMini label="Total saldo contoh" value={formatCurrency(totalBalance)} icon={<WalletCards size={16} />} compact />
      </div>

      <Card className="collection-list-card">
        <CardHeader className="list-card-header">
          <div><CardTitle>Daftar debitur</CardTitle><CardDescription>Gunakan pencarian untuk menemukan rekening pada antrean contoh.</CardDescription></div>
          <Badge variant="outline" className="demo-count-badge">DATA CONTOH</Badge>
        </CardHeader>
        <CardContent className="list-card-content">
          <div className="list-toolbar collection-demo-toolbar">
            <div className="search-field"><Search size={16} /><Input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Cari nama, rekening, cabang…" aria-label="Cari debitur" /></div>
            <FilterMenuSelect
              ariaLabel="Filter kantor"
              value={office}
              onValueChange={setOffice}
              className="office-filter"
              options={[
                { value: 'all', label: 'Semua kantor' },
                ...offices.map((name) => ({ value: name, label: name })),
              ]}
            />
            <FilterMenuSelect
              ariaLabel="Filter status"
              value={status}
              onValueChange={(value) => setStatus(value as (typeof statusOptions)[number])}
              className="status-filter"
              options={statusOptions.map((option) => ({ value: option, label: option }))}
            />
            <span className="result-count">{filtered.length} dari {debtors.length} debitur</span>
          </div>

          {filtered.length ? <>
            <div className="desktop-table-wrap">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Debitur / rekening</TableHead><TableHead>Status</TableHead><TableHead>Saldo contoh</TableHead><TableHead>Tunggakan</TableHead><TableHead>AO penanggung jawab</TableHead><TableHead className="text-right">Detail</TableHead>
                </TableRow></TableHeader>
                <TableBody>{filtered.map((debtor) => <DebtorTableRow debtor={debtor} key={debtor.id} />)}</TableBody>
              </Table>
            </div>
            <div className="mobile-debtor-list">{filtered.map((debtor) => <DebtorMobileCard debtor={debtor} key={debtor.id} />)}</div>
          </> : <div className="empty-state"><div className="empty-state-icon"><Search size={20} /></div><strong>Debitur tidak ditemukan</strong><p>Coba kata kunci, kantor, atau status lain.</p><Button variant="ghost" size="sm" onClick={() => { setSearchTerm(''); setOffice('all'); setStatus('Semua status') }}>Atur ulang filter</Button></div>}
        </CardContent>
        <div className="list-card-footer"><span>Data simulasi tidak terhubung ke API atau database.</span><span>Kontrak pencarian dan pagination menunggu API Collection.</span></div>
      </Card>
    </div>
  )
}

function DebtorTableRow({ debtor }: { debtor: Debtor }) {
  return <TableRow className="debtor-table-row">
    <TableCell><Link to={`/collection/${debtor.line}/${debtor.id}`} className="debtor-identity-link"><span className={`debtor-avatar line-${debtor.line}`}>{debtor.name.slice(-3)}</span><span><strong>{debtor.name}</strong><small>{debtor.account} · {debtor.branch}</small></span></Link></TableCell>
    <TableCell><StatusBadge status={debtor.status} /></TableCell>
    <TableCell className="amount-cell">{formatCurrency(debtor.balance)}</TableCell>
    <TableCell><span className="days-cell"><strong>{debtor.daysPastDue}</strong> hari</span></TableCell>
    <TableCell><span className="owner-cell"><span className="owner-avatar">{debtor.owner.slice(0, 1)}</span>{debtor.owner}</span></TableCell>
    <TableCell className="text-right"><Button asChild variant="ghost" size="icon-sm" aria-label={`Buka ${debtor.name}`}><Link to={`/collection/${debtor.line}/${debtor.id}`}><ChevronRight size={17} /></Link></Button></TableCell>
  </TableRow>
}

function DebtorMobileCard({ debtor }: { debtor: Debtor }) {
  return <Link to={`/collection/${debtor.line}/${debtor.id}`} className="mobile-debtor-card">
    <div className="mobile-debtor-top"><span className={`debtor-avatar line-${debtor.line}`}>{debtor.name.slice(-3)}</span><span className="mobile-debtor-title"><strong>{debtor.name}</strong><small>{debtor.account}</small></span><ChevronRight size={17} /></div>
    <div className="mobile-debtor-meta"><StatusBadge status={debtor.status} /><span className="days-cell"><strong>{debtor.daysPastDue}</strong> hari</span></div>
    <div className="mobile-debtor-bottom"><span>{debtor.branch}</span><strong>{formatCurrency(debtor.balance)}</strong></div>
  </Link>
}

export function DebtorDetailPage() {
  const { lineId = '', debtorId = '' } = useParams()
  const { activities } = useCollectionStore()
  if (!isCollectionLine(lineId)) return <NotFound />
  const debtor = demoDebtors.find((item) => item.id === debtorId && item.line === lineId)
  if (!debtor) return <NotFound />
  const history = activities.filter((activity) => activity.debtorId === debtor.id).sort((a, b) => b.date.localeCompare(a.date))
  const bePriority = lineId === 'fe' ? demoDebtors.find((item) => item.line === 'be' && item.account === debtor.account) : undefined

  return (
    <div className="page-stack">
      <div className="breadcrumbs"><Link to={`/collection/${lineId}`}>{lineInfo[lineId].label}</Link><ChevronRight size={14} /><span>Detail debitur</span></div>
      <PageHeader
        className="detail-heading"
        leading={<div className={`debtor-avatar detail-avatar line-${lineId}`}>{debtor.name.slice(-3)}</div>}
        eyebrow={<div className="overline">Rekening contoh · {debtor.account}</div>}
        title={debtor.name}
        description={<span className="detail-subtitle"><span>{debtor.branch}</span><i>·</i><span>{debtor.product}</span></span>}
        actions={<div className="detail-heading-actions"><Button asChild variant="outline"><Link to={`/collection/${lineId}/${debtor.id}/history`}><FileClock size={16} /> Riwayat</Link></Button><Button asChild variant="outline"><Link to={`/collection/${lineId}/${debtor.id}/visit`}><MapPinPlus size={16} /> Kunjungan</Link></Button><Button asChild className="primary-action"><Link to={`/collection/${lineId}/${debtor.id}/activity`}><Plus size={16} /> Catat aktivitas</Link></Button></div>}
      />

      <div className="detail-status-strip"><div><span>Status saat ini</span><StatusBadge status={debtor.status} /></div><span className="strip-divider" /><div><span>Lini penagihan</span><Badge variant="outline" className="line-badge">{lineInfo[lineId].label}</Badge></div><span className="strip-divider" /><div><span>AO penanggung jawab</span><strong>{debtor.owner}</strong></div>{bePriority && <Link className="prioritized-be-chip" to={`/collection/be/${bePriority.id}`}><ShieldAlert size={14} /> Prioritas BE · 180+</Link>}</div>

      <Tabs defaultValue="ringkasan" className="detail-tabs">
        <TabsList className="detail-tab-list"><TabsTrigger value="ringkasan">Ringkasan rekening</TabsTrigger><TabsTrigger value="aktivitas">Aktivitas terbaru <span className="tab-count">{history.length}</span></TabsTrigger></TabsList>
        <TabsContent value="ringkasan" className="detail-tab-content">
          <div className="detail-main-grid">
            <Card className="panel-card account-card">
              <CardHeader className="panel-heading"><div><CardTitle>Informasi rekening</CardTitle><CardDescription>Identitas dan nilai contoh untuk pratinjau.</CardDescription></div><Badge variant="secondary">SIMULASI</Badge></CardHeader>
              <CardContent><div className="account-info-grid">
                <InfoField label="Nomor rekening" value={debtor.account} /><InfoField label="Produk" value={debtor.product} /><InfoField label="Cabang" value={debtor.branch} /><InfoField label="AO penanggung jawab" value={debtor.owner} />
              </div></CardContent>
            </Card>
            <Card className="panel-card exposure-card">
              <CardHeader className="panel-heading"><div><CardTitle>Posisi penagihan</CardTitle><CardDescription>Angka contoh, bukan saldo aktual.</CardDescription></div><WalletCards size={18} className="panel-icon" /></CardHeader>
              <CardContent><div className="exposure-balance-label">Saldo contoh</div><strong className="exposure-balance">{formatCurrency(debtor.balance)}</strong><div className="exposure-detail-row"><span>Hari tunggakan</span><strong>{debtor.daysPastDue} hari</strong></div><div className="exposure-detail-row"><span>Tindak lanjut</span><strong>{debtor.nextAction}</strong></div><div className="exposure-detail-row"><span>Aktivitas terakhir</span><strong>{debtor.lastActivity}</strong></div></CardContent>
            </Card>
          </div>
          <Card className="panel-card detail-next-step"><div className="next-step-icon"><CalendarDays size={18} /></div><div><span>Tindak lanjut berikutnya</span><strong>{debtor.nextAction}</strong><small>Jadwal tindak lanjut final akan mengikuti data/API Collection.</small></div><Badge variant="outline">Contoh</Badge></Card>
        </TabsContent>
        <TabsContent value="aktivitas" className="detail-tab-content">
          <Card className="panel-card history-card">
            <CardHeader className="panel-heading"><div><CardTitle>Aktivitas terbaru</CardTitle><CardDescription>Catatan simulasi di sesi pratinjau ini.</CardDescription></div><Button asChild size="sm" className="primary-action"><Link to={`/collection/${lineId}/${debtor.id}/activity`}><Plus size={15} /> Catat aktivitas</Link></Button></CardHeader>
            <CardContent><ActivityList activities={history.slice(0, 5)} debtor={debtor} lineId={lineId} /></CardContent>
            <div className="panel-card-footer"><span>Catatan baru tersimpan sementara di browser sampai halaman dimuat ulang.</span><Button asChild variant="ghost" size="sm"><Link to={`/collection/${lineId}/${debtor.id}/history`}>Lihat riwayat lengkap <ArrowRight size={14} /></Link></Button></div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export function CollectionHistoryPage() {
  const { lineId = '', debtorId = '' } = useParams()
  const { activities } = useCollectionStore()
  if (!isCollectionLine(lineId)) return <NotFound />
  const debtor = demoDebtors.find((item) => item.id === debtorId && item.line === lineId)
  if (!debtor) return <NotFound />
  const history = activities.filter((activity) => activity.debtorId === debtor.id).sort((a, b) => b.date.localeCompare(a.date))

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to={`/collection/${lineId}`}>{lineInfo[lineId].label}</Link><ChevronRight size={14} /><Link to={`/collection/${lineId}/${debtor.id}`}>{debtor.name}</Link><ChevronRight size={14} /><span>Riwayat aktivitas</span></div>
    <PageHeader className="history-intro" eyebrow={<div className="overline">Riwayat rekening</div>} title="Riwayat aktivitas" description={<>{debtor.name} <i>·</i> {debtor.account} <i>·</i> {debtor.branch}</>} actions={<Button asChild variant="outline"><Link to={`/collection/${lineId}/${debtor.id}`}><ArrowLeft size={16} /> Detail debitur</Link></Button>} />
    <Card className="panel-card history-card full-history-card">
      <CardHeader className="panel-heading"><div><CardTitle>Catatan aktivitas</CardTitle><CardDescription>{history.length} catatan contoh · paling baru ditampilkan lebih dulu</CardDescription></div><Button asChild className="primary-action"><Link to={`/collection/${lineId}/${debtor.id}/activity`}><Plus size={16} /> Catat aktivitas</Link></Button></CardHeader>
      <CardContent>{history.length ? <ActivityList activities={history} debtor={debtor} lineId={lineId} editable /> : <div className="empty-state"><div className="empty-state-icon"><Activity size={20} /></div><strong>Belum ada riwayat</strong><p>Catatan aktivitas untuk debitur ini akan muncul di sini.</p></div>}</CardContent>
      <div className="list-card-footer"><span>Mode pratinjau lokal · perubahan hilang setelah refresh.</span><span>Format field akhir mengikuti kontrak API.</span></div>
    </Card>
  </div>
}

export function CollectionActivityPage() {
  const { lineId = '', debtorId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { activities, saveActivity } = useCollectionStore()
  if (!isCollectionLine(lineId)) return <NotFound />
  const debtor = demoDebtors.find((item) => item.id === debtorId && item.line === lineId)
  if (!debtor) return <NotFound />
  const editId = searchParams.get('edit')
  const initial = activities.find((activity) => activity.id === editId)

  return <CollectionActivityForm key={`${debtor.id}:${initial?.id || 'new'}`} debtor={debtor} lineId={lineId} initial={initial} saveActivity={saveActivity} navigate={navigate} />
}

function CollectionActivityForm({
  debtor,
  lineId,
  initial,
  saveActivity,
  navigate,
}: {
  debtor: Debtor
  lineId: CollectionLine
  initial?: CollectionActivity
  saveActivity: (activity: Omit<CollectionActivity, 'id'> & { id?: string }) => CollectionActivity
  navigate: ReturnType<typeof useNavigate>
}) {
  const [type, setType] = useState(initial?.type || 'Telepon')
  const [result, setResult] = useState(initial?.result || 'Terhubung')
  const [note, setNote] = useState(initial?.note || '')
  const [promiseAmount, setPromiseAmount] = useState(initial?.promiseAmount ? String(initial.promiseAmount) : '')
  const [promiseDate, setPromiseDate] = useState(initial?.promiseDate || '')
  const requiresPromise = result === 'Janji bayar'

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const activity: Omit<CollectionActivity, 'id'> & { id?: string } = {
      ...(initial?.id ? { id: initial.id } : {}),
      debtorId: debtor.id,
      date: new Date().toISOString(),
      type,
      result,
      note: note.trim(),
      ...(requiresPromise && promiseAmount ? { promiseAmount: Number(promiseAmount) } : {}),
      ...(requiresPromise && promiseDate ? { promiseDate } : {}),
      author: debtor.owner,
    }
    saveActivity(activity)
    toast.success(initial ? 'Aktivitas contoh diperbarui' : 'Aktivitas contoh ditambahkan', { description: 'Perubahan hanya tersimpan di sesi browser ini.' })
    navigate(`/collection/${lineId}/${debtor.id}/history`)
  }

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to={`/collection/${lineId}`}>{lineInfo[lineId].label}</Link><ChevronRight size={14} /><Link to={`/collection/${lineId}/${debtor.id}`}>{debtor.name}</Link><ChevronRight size={14} /><span>{initial ? 'Ubah aktivitas' : 'Catat aktivitas'}</span></div>
    <PageHeader className="history-intro" eyebrow={<div className="overline">{initial ? 'Ubah catatan contoh' : 'Catatan contoh'} · {debtor.account}</div>} title={initial ? 'Ubah aktivitas' : 'Catat aktivitas'} description={<>{debtor.name} <i>·</i> {debtor.branch}</>} actions={<Button asChild variant="outline"><Link to={`/collection/${lineId}/${debtor.id}/history`}><ArrowLeft size={16} /> Kembali</Link></Button>} />

    <div className="activity-form-layout">
      <Card className="panel-card activity-form-card">
        <CardHeader><CardTitle>Detail tindak lanjut</CardTitle><CardDescription>Contoh form untuk review UI. Field dan aturan final perlu mengikuti proses/API.</CardDescription></CardHeader>
        <CardContent><form onSubmit={handleSubmit} className="activity-form">
          <div className="form-two-col">
            <div className="form-field"><Label htmlFor="activity-type">Jenis aktivitas <span className="required-star">*</span></Label><Select value={type} onValueChange={setType}><SelectTrigger id="activity-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Telepon">Telepon</SelectItem><SelectItem value="Pesan tertulis">Pesan tertulis</SelectItem><SelectItem value="Koordinasi internal">Koordinasi internal</SelectItem></SelectContent></Select></div>
            <div className="form-field"><Label htmlFor="activity-result">Hasil aktivitas <span className="required-star">*</span></Label><Select value={result} onValueChange={setResult}><SelectTrigger id="activity-result"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Terhubung">Terhubung</SelectItem><SelectItem value="Bertemu debitur">Bertemu debitur</SelectItem><SelectItem value="Janji bayar">Janji bayar</SelectItem><SelectItem value="Debitur tidak ditemui">Debitur tidak ditemui</SelectItem><SelectItem value="Tidak terhubung">Tidak terhubung</SelectItem><SelectItem value="Perlu tindak lanjut">Perlu tindak lanjut</SelectItem></SelectContent></Select></div>
          </div>
          {requiresPromise && <div className="promise-fields"><div className="promise-fields-heading"><CalendarDays size={16} /><div><strong>Rincian janji bayar</strong><span>Diisi saat hasil aktivitas berupa janji bayar.</span></div></div><div className="form-two-col"><div className="form-field"><Label htmlFor="promise-amount">Nominal janji bayar</Label><div className="money-input-prefix"><span>Rp</span><Input id="promise-amount" inputMode="numeric" type="number" min="0" value={promiseAmount} onChange={(event) => setPromiseAmount(event.target.value)} placeholder="0" /></div></div><div className="form-field"><Label htmlFor="promise-date">Tanggal janji bayar</Label><Input id="promise-date" type="date" value={promiseDate} onChange={(event) => setPromiseDate(event.target.value)} /></div></div></div>}
          <div className="form-field"><Label htmlFor="activity-note">Catatan tindakan <span className="required-star">*</span></Label><Textarea id="activity-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tuliskan ringkasan komunikasi atau tindak lanjut…" required minLength={3} rows={5} /><span className="field-hint">Hindari memasukkan data sensitif ke form pratinjau ini.</span></div>
          <div className="form-two-col form-readonly-row"><div><span>Tanggal pencatatan</span><strong>Otomatis saat simpan</strong></div><div><span>AO pencatat</span><strong>{debtor.owner}</strong></div></div>
          <div className="form-action-row"><Button asChild type="button" variant="outline"><Link to={`/collection/${lineId}/${debtor.id}/history`}>Batal</Link></Button><Button className="primary-action" type="submit" disabled={!note.trim()}>{initial ? 'Simpan perubahan' : 'Simpan aktivitas'} <Check size={16} /></Button></div>
        </form></CardContent>
      </Card>
      <aside className="activity-context-card"><div className="activity-context-icon"><MapPin size={17} /></div><div><strong>Informasi debitur</strong><span>{debtor.name}</span><span>{debtor.account}</span><span>{debtor.branch}</span></div><div className="activity-context-divider" /><div><span>Saldo contoh</span><strong>{formatCurrency(debtor.balance)}</strong><span>Tunggakan: {debtor.daysPastDue} hari</span></div><div className="activity-context-note"><Info size={14} /> Lokasi, foto/lampiran, dan field aktivitas lain belum diputuskan.</div></aside>
    </div>
  </div>
}

function SummaryMini({ label, value, icon, compact = false }: { label: string; value: string; icon: ReactNode; compact?: boolean }) {
  return <Card className={`summary-mini${compact ? ' summary-mini-compact' : ''}`}><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}

function StatusBadge({ status }: { status: Debtor['status'] }) {
  const tone = status === 'Janji bayar' ? 'promise' : status === 'Dalam pemantauan' ? 'monitor' : status === 'Selesai' ? 'done' : 'followup'
  return <Badge className={`status-badge status-${tone}`}><span className="status-dot" />{status}</Badge>
}

function InfoField({ label, value }: { label: string; value: string }) {
  return <div className="info-field"><span>{label}</span><strong>{value}</strong></div>
}

function ActivityList({ activities, debtor, lineId, editable = false }: { activities: CollectionActivity[]; debtor: Debtor; lineId: CollectionLine; editable?: boolean }) {
  return <div className="activity-timeline-list">{activities.map((activity) => <article className="activity-entry" key={activity.id}>
    <div className="timeline-column"><span className="timeline-marker"><Activity size={14} /></span><span className="timeline-stem" /></div>
    <div className="activity-entry-body">
      <div className="activity-entry-heading"><div><span className="activity-kind">{activity.type}</span><span className="activity-date"><Clock3 size={13} /> {formatDateTime(activity.date)}</span></div><Badge className={`status-badge status-${activity.result === 'Janji bayar' ? 'promise' : 'monitor'}`}>{activity.result}</Badge></div>
      <p>{activity.note}</p>
      {activity.promiseAmount && <div className="promise-summary"><span>Janji bayar</span><strong>{formatCurrency(activity.promiseAmount)}</strong>{activity.promiseDate && <span>· {formatDate(activity.promiseDate)}</span>}</div>}
          <div className="activity-entry-footer"><span><span className="owner-avatar small-owner-avatar">{activity.author.slice(0, 1)}</span> {activity.author}</span>{activity.type === 'Kunjungan' && <Button asChild variant="ghost" size="sm"><Link to={`/collection/visits/${encodeURIComponent(activity.id)}`}>Detail kunjungan</Link></Button>}{editable && activity.type !== 'Kunjungan' && <Button asChild variant="ghost" size="sm"><Link to={`/collection/${lineId}/${debtor.id}/activity?edit=${encodeURIComponent(activity.id)}`}>Ubah</Link></Button>}</div>
    </div>
  </article>)}</div>
}

function NotFound() {
  return <Card className="not-found-card"><CardContent><div className="empty-state-icon"><Search size={20} /></div><h2>Halaman tidak ditemukan</h2><p>Alamat ini tidak cocok dengan lini penagihan yang tersedia.</p><Button asChild><Link to="/">Kembali ke ringkasan</Link></Button></CardContent></Card>
}

