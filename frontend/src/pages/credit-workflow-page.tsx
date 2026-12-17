import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CalendarClock, Check, CircleAlert, ClipboardCheck, LoaderCircle, Phone, Search, UserRound, UsersRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'
import {
  addCreditReferralFollowUp,
  assignCreditReferral,
  createCreditReferral,
  finalizeCreditReferral,
  loadCreditAos,
  loadCreditAgenda,
  loadCreditReferral,
  loadCreditReferrals,
  loadCreditWorkflow,
  saveCreditReferralRac,
  type CreditReferral,
  type CreditWorkflowAo,
  type CreditWorkflowBootstrap,
} from '@/lib/credit-workflow-api'

const basePath = appContext?.basePath || ''
const dateToday = new Date().toLocaleDateString('en-CA')

function formatDate(value?: string | null) {
  if (!value) return 'Belum ada'
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function statusText(item: CreditReferral) {
  switch (item.workflow_status) {
    case 'MENUNGGU_PENUGASAN': return 'Menunggu penugasan AO'
    case 'FOLLOW_UP_AWAL': return 'Follow-up awal'
    case 'RAC_TIDAK_LOLOS': return 'Tidak lolos RAC'
    case 'PIPELINE': return 'Dalam pipeline'
    case 'KREDIT_TERJADI': return 'Kredit terjadi'
    case 'TIDAK_MENJADI_KREDIT': return 'Tidak menjadi kredit'
  }
}

function StatusBadge({ item }: { item: CreditReferral }) {
  const isComplete = Boolean(item.final_outcome) || item.workflow_status === 'RAC_TIDAK_LOLOS'
  return <Badge variant={item.workflow_status === 'PIPELINE' ? 'default' : isComplete ? 'outline' : 'secondary'} className={`credit-status credit-status-${item.workflow_status.toLowerCase()}`}>{statusText(item)}</Badge>
}

function workflowError(error: unknown) {
  return error instanceof Error ? error.message : 'Permintaan gagal. Coba lagi.'
}

export function CreditWorkflowPage() {
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const isOverview = pathname === '/credit'
  const isAssignment = pathname.startsWith('/credit/assignment')
  const isPipeline = pathname.startsWith('/credit/pipeline')
  const isAgenda = pathname.startsWith('/credit/agenda')
  const [bootstrap, setBootstrap] = useState<CreditWorkflowBootstrap | null>(null)
  const bootstrapCache = useRef<CreditWorkflowBootstrap | null>(null)
  const [items, setItems] = useState<CreditReferral[]>([])
  const [pipelineItems, setPipelineItems] = useState<CreditReferral[]>([])
  const [selected, setSelected] = useState<CreditReferral | null>(null)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [newProspect, setNewProspect] = useState({ customer_name: '', phone_number: '', business_summary: '', location_note: '', kode_kantor: '' })
  const [followUp, setFollowUp] = useState({ method: 'TELEPON', result: '', next_step: '', next_follow_up_date: '' })
  const [racNote, setRacNote] = useState('')
  const [finalNote, setFinalNote] = useState('')
  const [assignmentId, setAssignmentId] = useState<number | null>(null)
  const [assignmentAo, setAssignmentAo] = useState('')
  const [aoList, setAoList] = useState<CreditWorkflowAo[]>([])
  const [aoLoading, setAoLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      if (!bootstrapCache.current) {
        const initial = await loadCreditWorkflow(basePath)
        bootstrapCache.current = initial
        setBootstrap(initial)
      }
      if (isOverview) {
        const [referrals, pipeline] = await Promise.all([
          bootstrapCache.current?.permissions.can_view_referrals
            ? loadCreditReferrals(basePath, 'referrals', '')
            : Promise.resolve({ items: [] as CreditReferral[] }),
          bootstrapCache.current?.permissions.can_view_pipeline
            ? loadCreditReferrals(basePath, 'pipeline', '')
            : Promise.resolve({ items: [] as CreditReferral[] }),
        ])
        setItems(referrals.items)
        setPipelineItems(pipeline.items)
      } else if (isAgenda) {
        const agenda = await loadCreditAgenda(basePath)
        setItems(agenda.items)
        setPipelineItems([])
      } else {
        const results = await loadCreditReferrals(basePath, isPipeline ? 'pipeline' : 'referrals', search.trim())
        setItems(results.items)
        setPipelineItems([])
      }
    } catch (error) {
      setLoadError(workflowError(error))
    } finally {
      setLoading(false)
    }
  }, [isOverview, isPipeline, isAgenda, search])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (searchParams.get('new') !== '1' || !bootstrap?.permissions.can_input) return
    setCreateOpen(true)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('new')
    setSearchParams(nextParams, { replace: true })
  }, [bootstrap, searchParams, setSearchParams])

  const counts = useMemo(() => ({
    assigned: items.filter((item) => item.assigned_to).length,
    waiting: items.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN').length,
    completed: items.filter((item) => item.final_outcome || item.workflow_status === 'RAC_TIDAK_LOLOS').length,
  }), [items])

  async function openDetail(item: CreditReferral) {
    try {
      const detail = await loadCreditReferral(basePath, item.id)
      setSelected(detail)
      setDetailOpen(true)
      setRacNote(detail.rac_note || '')
      setFinalNote(detail.final_note || '')
    } catch (error) {
      toast.error('Detail prospek gagal dimuat', { description: workflowError(error) })
    }
  }

  async function reloadDetail() {
    if (!selected) return
    const detail = await loadCreditReferral(basePath, selected.id)
    setSelected(detail)
    await refresh()
  }

  async function submitReferral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    try {
      await createCreditReferral(basePath, newProspect)
      toast.success('Referal prospek kredit dicatat')
      setNewProspect({ customer_name: '', phone_number: '', business_summary: '', location_note: '', kode_kantor: '' })
      setCreateOpen(false)
      await refresh()
    } catch (error) {
      toast.error('Referal gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function openAssignment(item: CreditReferral) {
    setAssignmentId(item.id)
    setAssignmentAo(item.assigned_to || '')
    setAoList([])
    setAoLoading(true)
    try {
      const result = await loadCreditAos(basePath, item.kode_kantor)
      setAoList(result.items)
    } catch (error) {
      toast.error('Daftar AO gagal dimuat', { description: workflowError(error) })
      setAssignmentId(null)
    } finally {
      setAoLoading(false)
    }
  }

  async function submitAssignment(item: CreditReferral) {
    if (!assignmentAo) return
    setSaving(true)
    try {
      await assignCreditReferral(basePath, { referral_id: item.id, assigned_to: assignmentAo })
      toast.success('Prospek diteruskan ke AO Kredit')
      setAssignmentId(null)
      await refresh()
    } catch (error) {
      toast.error('Penugasan gagal', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function submitFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setSaving(true)
    try {
      await addCreditReferralFollowUp(basePath, { referral_id: selected.id, ...followUp, follow_up_date: dateToday, next_follow_up_date: followUp.next_follow_up_date || undefined })
      toast.success('Follow-up disimpan')
      setFollowUp({ method: 'TELEPON', result: '', next_step: '', next_follow_up_date: '' })
      await reloadDetail()
    } catch (error) {
      toast.error('Follow-up gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function chooseRac(rac_result: 'LOLOS' | 'TIDAK_LOLOS') {
    if (!selected) return
    setSaving(true)
    try {
      await saveCreditReferralRac(basePath, { referral_id: selected.id, rac_result, rac_note: racNote })
      toast.success(rac_result === 'LOLOS' ? 'Prospek masuk pipeline' : 'Prospek ditutup: tidak lolos RAC')
      await reloadDetail()
    } catch (error) {
      toast.error('Hasil RAC gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function chooseFinal(final_outcome: 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT') {
    if (!selected) return
    setSaving(true)
    try {
      await finalizeCreditReferral(basePath, { referral_id: selected.id, final_outcome, final_note: finalNote })
      toast.success('Hasil akhir prospek dicatat')
      await reloadDetail()
    } catch (error) {
      toast.error('Hasil akhir gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  const canAssign = bootstrap?.permissions.can_assign === true
  const canViewPipeline = bootstrap?.permissions.can_view_pipeline === true
  const isAssignedAo = bootstrap?.permissions.is_credit_ao === true && selected?.assigned_to === appContext?.user?.employeeId
  const canWorkSelected = isAssignedAo || appContext?.user?.role === 'developer'
  const selectedActive = selected && !selected.final_outcome && selected.rac_result !== 'TIDAK_LOLOS'
  const followUpPermission = selected?.rac_result === 'LOLOS'
    ? bootstrap?.permissions.can_pipeline_follow_up
    : bootstrap?.permissions.can_initial_follow_up
  const canAddFollowUp = Boolean(selectedActive && selected?.assigned_to && canWorkSelected && followUpPermission)
  const visibleItems = isAssignment
    ? items.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN')
    : items
  const title = isOverview ? 'Ringkasan Kredit' : isAssignment ? 'Penugasan AO' : isAgenda ? 'Agenda AO' : isPipeline ? 'Pipeline Kredit' : 'Prospek'

  return <div className="page-stack credit-workflow-page">
    <div className="credit-workflow-intro">
      <div>
        <span className="overline"><span className="overline-mark" />Pemasaran kredit</span>
        <h1>{title}</h1>
        <p>{isOverview ? 'Pantau referal, penugasan AO, dan pipeline kredit sesuai cakupan Anda.' : isAssignment ? 'Pilih AO Kredit di cabang prospek untuk setiap referal yang belum ditugaskan.' : isAgenda ? 'Jadwal tindak lanjut prospek yang menjadi kelolaan Anda, termasuk jadwal yang sudah lewat.' : isPipeline ? 'Prospek yang lolos RAC dan sedang ditindaklanjuti AO sampai hasil akhir.' : 'Input referal dan pantau tindak lanjut prospek sebelum masuk pipeline.'}</p>
      </div>
    </div>

    <div className="credit-workflow-summary" aria-label="Ringkasan prospek">
      <div className="credit-summary-item"><span className="credit-summary-icon"><UsersRound size={17} /></span><span><small>{isOverview ? 'Prospek sebelum pipeline' : isPipeline ? 'Dalam pipeline' : isAssignment ? 'Menunggu penugasan' : isAgenda ? 'Jadwal AO' : 'Referal ditemukan'}</small><strong>{loading ? '—' : items.length}</strong></span></div>
      <div className="credit-summary-item"><span className="credit-summary-icon"><UserRound size={17} /></span><span><small>{isAgenda ? 'Terlambat' : isOverview ? 'Pipeline aktif' : 'Sudah ada AO'}</small><strong>{loading ? '—' : isAgenda ? items.filter((item) => Boolean(item.agenda_date && item.agenda_date < dateToday)).length : isOverview ? pipelineItems.filter((item) => !item.final_outcome).length : counts.assigned}</strong></span></div>
      <div className="credit-summary-item"><span className="credit-summary-icon"><CalendarClock size={17} /></span><span><small>{isAgenda ? 'Jadwal hari ini' : isOverview ? 'Menunggu penugasan' : isPipeline ? 'Hasil akhir' : 'Perlu tindakan'}</small><strong>{loading ? '—' : isAgenda ? items.filter((item) => item.agenda_date === dateToday).length : isOverview || isAssignment ? counts.waiting : isPipeline ? counts.completed : counts.waiting}</strong></span></div>
    </div>

    {isOverview && <div className="credit-overview-links">
      <Link to="/credit/referrals"><span className="credit-overview-icon"><ClipboardCheck size={18} /></span><span><strong>Prospek</strong><small>Input dan tindak lanjut sebelum RAC</small></span><span className="credit-overview-count">{items.length}</span></Link>
      {canAssign && <Link to="/credit/assignment"><span className="credit-overview-icon"><UsersRound size={18} /></span><span><strong>Penugasan AO</strong><small>Referal yang menunggu AO</small></span><span className="credit-overview-count">{counts.waiting}</span></Link>}
      {canViewPipeline && <Link to="/credit/pipeline"><span className="credit-overview-icon"><CalendarClock size={18} /></span><span><strong>Pipeline Kredit</strong><small>Prospek lolos RAC sampai hasil akhir</small></span><span className="credit-overview-count">{pipelineItems.length}</span></Link>}
    </div>}
    {!isOverview && !isPipeline && !isAssignment && !isAgenda && <div className="credit-flow-note"><ClipboardCheck size={17} /><p><strong>Alur saat ini</strong><span>Referal ditugaskan ke AO, lalu AO mencatat follow-up awal dan RAC. Prospek yang lolos baru tampil di pipeline.</span></p></div>}
    {isPipeline && !canViewPipeline && <div className="credit-access-note" role="note">Pipeline kredit belum tersedia untuk akun ini.</div>}

    {!isOverview && <Card className="credit-referral-list-card">
      <CardHeader className="credit-list-header">
        <div><CardTitle>{isAgenda ? 'Jadwal tindak lanjut' : isPipeline ? 'Prospek dalam pipeline' : isAssignment ? 'Antrean penugasan' : 'Daftar prospek'}</CardTitle><CardDescription>{isAgenda ? 'Jadwal berasal dari tanggal follow-up berikutnya yang Anda catat pada detail prospek.' : isPipeline ? 'Klik prospek untuk mencatat follow-up atau hasil akhir.' : isAssignment ? 'Referal masuk mengikuti cabang prospek. Pilih AO Kredit aktif dari cabang tersebut.' : 'Buka detail prospek untuk melihat status, riwayat follow-up, dan RAC jika Anda AO pengelola.'}</CardDescription></div>
        {!isAgenda && <div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau kontak" aria-label="Cari prospek" /></div>}
      </CardHeader>
      <CardContent className="credit-table-content">
        {loadError && <div className="credit-list-state credit-list-error" role="alert"><CircleAlert size={18} /><span>{loadError}</span><Button variant="outline" size="sm" onClick={() => void refresh()}>Coba lagi</Button></div>}
        <div className="credit-table-wrap">
          <Table className="credit-referral-table">
            <TableHeader><TableRow>
              {isAgenda ? <><TableHead>Jadwal</TableHead><TableHead>Tindak lanjut</TableHead><TableHead>Prospek</TableHead><TableHead>Cabang</TableHead><TableHead>Status</TableHead><TableHead className="credit-table-action-head">Aksi</TableHead></> : <><TableHead>Prospek</TableHead><TableHead>Cabang</TableHead><TableHead>Penginput</TableHead><TableHead>AO pengelola</TableHead><TableHead>Status</TableHead><TableHead>Aktivitas</TableHead><TableHead className="credit-table-action-head">Aksi</TableHead></>}
            </TableRow></TableHeader>
            <TableBody>
              {loading && <TableRow><TableCell colSpan={isAgenda ? 6 : 7} className="credit-table-state"><LoaderCircle size={16} className="credit-spinner" />{isAgenda ? 'Memuat agenda…' : 'Memuat prospek…'}</TableCell></TableRow>}
              {!loading && !loadError && visibleItems.length === 0 && <TableRow><TableCell colSpan={isAgenda ? 6 : 7} className="credit-table-state"><strong>{isAgenda ? 'Belum ada jadwal tindak lanjut' : search ? 'Prospek tidak ditemukan' : isPipeline ? 'Belum ada prospek yang lolos RAC' : isAssignment ? 'Tidak ada referal yang menunggu penugasan' : 'Belum ada referal'}</strong><span>{isAgenda ? 'Catat follow-up pada detail prospek dan isi tanggal jadwal berikutnya agar muncul di sini.' : search ? 'Coba kata kunci lain.' : isPipeline ? 'Prospek muncul setelah RAC dinyatakan lolos.' : isAssignment ? 'Referal yang belum memiliki AO akan muncul di sini.' : 'Referal dari pegawai akan muncul di sini.'}</span></TableCell></TableRow>}
              {!loading && !loadError && visibleItems.map((item) => <Fragment key={item.id}>
                <TableRow>
                  {isAgenda ? <><TableCell><strong>{formatDate(item.agenda_date)}</strong></TableCell><TableCell>{item.agenda_step || 'Follow-up'}</TableCell><TableCell><button type="button" className="credit-table-prospect" onClick={() => void openDetail(item)}><strong>{item.customer_name}</strong><small>{item.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></button></TableCell><TableCell>{item.nama_kantor || item.kode_kantor}</TableCell><TableCell><StatusBadge item={item} /></TableCell><TableCell><Button size="sm" variant="ghost" onClick={() => void openDetail(item)}>Buka</Button></TableCell></> : <><TableCell><button type="button" className="credit-table-prospect" onClick={() => void openDetail(item)}><strong>{item.customer_name}</strong><small>{item.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></button></TableCell>
                  <TableCell>{item.nama_kantor || item.kode_kantor}</TableCell>
                  <TableCell>{item.referrer_name}</TableCell>
                  <TableCell>{item.assigned_name || 'Belum ditugaskan'}</TableCell>
                  <TableCell><StatusBadge item={item} /></TableCell>
                  <TableCell>{formatDate(item.updated_at || item.created_at)}</TableCell>
                  <TableCell><div className="credit-table-actions"><Button size="sm" variant="ghost" onClick={() => void openDetail(item)}>Detail</Button>{isAssignment && canAssign && item.workflow_status === 'MENUNGGU_PENUGASAN' && <Button size="sm" variant="outline" onClick={() => void openAssignment(item)}>Pilih AO</Button>}</div></TableCell></>}
                </TableRow>
                {isAssignment && assignmentId === item.id && <TableRow><TableCell colSpan={7}><div className="credit-table-assignment">
                  {aoLoading ? <span className="credit-inline-loading"><LoaderCircle size={14} className="credit-spinner" /> Memuat AO cabang…</span> : <>
                    <span>Teruskan ke AO Kredit di {item.nama_kantor || item.kode_kantor}</span>
                    <select value={assignmentAo} onChange={(event) => setAssignmentAo(event.target.value)} aria-label={`Pilih AO untuk ${item.customer_name}`}><option value="">Pilih AO Kredit</option>{aoList.map((ao) => <option key={ao.employee_id} value={ao.employee_id}>{ao.full_name}</option>)}</select>
                    <Button size="sm" onClick={() => void submitAssignment(item)} disabled={saving || !assignmentAo}>Teruskan</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAssignmentId(null)}>Batal</Button>
                  </>}
                </div></TableCell></TableRow>}
              </Fragment>)}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      {!loading && !loadError && visibleItems.length > 0 && <div className="credit-list-footer">Menampilkan hingga {visibleItems.length} prospek</div>}
    </Card>}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
      <DialogContent className="credit-workflow-dialog">
        <DialogHeader><DialogTitle>Input referal prospek kredit</DialogTitle><DialogDescription>Referalkan calon nasabah dari cabang mana pun. Penginput tercatat otomatis dari sesi Anda.</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submitReferral(event)} className="credit-form">
          <div className="credit-field"><Label htmlFor="credit-customer-name">Nama calon nasabah</Label><Input id="credit-customer-name" value={newProspect.customer_name} onChange={(event) => setNewProspect({ ...newProspect, customer_name: event.target.value })} autoComplete="name" required /></div>
          <div className="credit-field"><Label htmlFor="credit-customer-phone">Nomor kontak</Label><Input id="credit-customer-phone" value={newProspect.phone_number} onChange={(event) => setNewProspect({ ...newProspect, phone_number: event.target.value })} inputMode="tel" autoComplete="tel" required /></div>
          <div className="credit-field"><Label htmlFor="credit-customer-office">Cabang prospek</Label><select id="credit-customer-office" className="credit-select" value={newProspect.kode_kantor} onChange={(event) => setNewProspect({ ...newProspect, kode_kantor: event.target.value })} required><option value="">Pilih cabang calon nasabah</option>{bootstrap?.offices.filter((office) => office.kode_kantor !== '000').map((office) => <option key={office.kode_kantor} value={office.kode_kantor}>{office.nama_kantor}</option>)}</select><small>Cabang prospek berbeda dari cabang penginput? Tetap bisa dipilih.</small></div>
          <div className="credit-field"><Label htmlFor="credit-business">Gambaran usaha atau pekerjaan <span>(opsional)</span></Label><Input id="credit-business" value={newProspect.business_summary} onChange={(event) => setNewProspect({ ...newProspect, business_summary: event.target.value })} placeholder="Contoh: usaha toko bahan bangunan" /></div>
          <div className="credit-field"><Label htmlFor="credit-location">Lokasi atau catatan referal <span>(opsional)</span></Label><Textarea id="credit-location" rows={3} value={newProspect.location_note} onChange={(event) => setNewProspect({ ...newProspect, location_note: event.target.value })} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button><Button type="submit" disabled={saving || !bootstrap?.permissions.can_input}>{saving ? 'Menyimpan…' : 'Simpan referal'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
      <DialogContent className="credit-workflow-dialog credit-detail-dialog">
        <DialogHeader><DialogTitle>{selected?.customer_name || 'Detail prospek'}</DialogTitle><DialogDescription>Cabang prospek {selected?.nama_kantor || selected?.kode_kantor} · Referal dari {selected?.referrer_name}{selected?.referrer_branch_name ? `, ${selected.referrer_branch_name}` : ''}</DialogDescription></DialogHeader>
        {selected && <div className="credit-detail-content">
          <div className="credit-detail-status"><StatusBadge item={selected} /><span>Masuk {formatDate(selected.created_at)}</span></div>
          <div className="credit-detail-facts"><div><small>Nomor kontak</small><strong>{selected.phone_number}</strong></div><div><small>Usaha / pekerjaan</small><strong>{selected.business_summary || 'Belum dicatat'}</strong></div><div><small>AO pengelola</small><strong>{selected.assigned_name || 'Belum ditugaskan'}</strong></div><div><small>Lokasi / catatan</small><strong>{selected.location_note || 'Belum dicatat'}</strong></div></div>
          {canAddFollowUp && <section className="credit-detail-section"><h3><Phone size={15} />Catat follow-up {selected.rac_result === 'LOLOS' ? 'pipeline' : 'awal'}</h3><form onSubmit={(event) => void submitFollowUp(event)} className="credit-form">
            <div className="credit-form-two"><div className="credit-field"><Label>Metode</Label><select className="credit-select" value={followUp.method} onChange={(event) => setFollowUp({ ...followUp, method: event.target.value })}><option value="TELEPON">Telepon</option><option value="WHATSAPP">WhatsApp</option><option value="KUNJUNGAN">Kunjungan</option><option value="LAINNYA">Lainnya</option></select></div><div className="credit-field"><Label>Tanggal follow-up</Label><Input type="date" value={dateToday} readOnly /></div></div>
            <div className="credit-field"><Label>Hasil follow-up</Label><Textarea rows={2} value={followUp.result} onChange={(event) => setFollowUp({ ...followUp, result: event.target.value })} required /></div>
            <div className="credit-form-two"><div className="credit-field"><Label>Langkah selanjutnya <span>(opsional)</span></Label><Input value={followUp.next_step} onChange={(event) => setFollowUp({ ...followUp, next_step: event.target.value })} /></div><div className="credit-field"><Label>Jadwal berikutnya <span>(akan tampil di Agenda AO)</span></Label><Input type="date" value={followUp.next_follow_up_date} onChange={(event) => setFollowUp({ ...followUp, next_follow_up_date: event.target.value })} /></div></div>
            <Button type="submit" size="sm" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan follow-up'}</Button>
          </form></section>}
          {!selected.rac_result && canWorkSelected && bootstrap?.permissions.can_decide_rac && <section className="credit-rac-box"><div><strong>RAC singkat</strong><span>Penilaian sementara sebelum prospek masuk pipeline.</span></div><div className="credit-field"><Label>Catatan penilaian <span>(alasan wajib jika tidak lolos)</span></Label><Textarea rows={2} value={racNote} onChange={(event) => setRacNote(event.target.value)} /></div>{selected.follow_ups?.some((entry) => entry.phase === 'SEBELUM_RAC') ? <div className="credit-choice-row"><Button type="button" variant="outline" onClick={() => void chooseRac('TIDAK_LOLOS')} disabled={saving || !racNote.trim()}><X size={15} /> Tidak lolos</Button><Button type="button" onClick={() => void chooseRac('LOLOS')} disabled={saving}><Check size={15} /> Lolos, masukkan pipeline</Button></div> : <p className="credit-inline-help">Catat minimal satu follow-up awal sebelum mengisi RAC.</p>}</section>}
          {selected.rac_result === 'LOLOS' && !selected.final_outcome && canWorkSelected && bootstrap?.permissions.can_finalize_pipeline && <section className="credit-rac-box credit-final-box"><div><strong>Hasil akhir pipeline</strong><span>Catat setelah follow-up pada tahap pipeline.</span></div><div className="credit-field"><Label>Catatan hasil <span>(alasan wajib jika tidak menjadi kredit)</span></Label><Textarea rows={2} value={finalNote} onChange={(event) => setFinalNote(event.target.value)} /></div>{selected.follow_ups?.some((entry) => entry.phase === 'PIPELINE') ? <div className="credit-choice-row"><Button type="button" variant="outline" onClick={() => void chooseFinal('TIDAK_MENJADI_KREDIT')} disabled={saving || !finalNote.trim()}><X size={15} /> Tidak menjadi kredit</Button><Button type="button" onClick={() => void chooseFinal('KREDIT_TERJADI')} disabled={saving}><Check size={15} /> Kredit terjadi</Button></div> : <p className="credit-inline-help">Catat minimal satu follow-up pipeline sebelum mengisi hasil akhir.</p>}</section>}
          {selected.rac_result === 'TIDAK_LOLOS' && <div className="credit-result-note"><CircleAlert size={15} /><span>RAC tidak lolos · {selected.rac_note}</span></div>}
          {selected.final_outcome && <div className="credit-result-note"><Check size={15} /><span>{statusText(selected)}{selected.final_note ? ` · ${selected.final_note}` : ''}</span></div>}
          <section className="credit-detail-section credit-history-section"><h3><CalendarClock size={15} />Riwayat follow-up</h3>{selected.follow_ups?.length ? selected.follow_ups.map((entry) => <div className="credit-followup-entry" key={entry.id}><span className="credit-followup-marker" /><div><strong>{entry.method === 'TELEPON' ? 'Telepon' : entry.method === 'WHATSAPP' ? 'WhatsApp' : entry.method === 'KUNJUNGAN' ? 'Kunjungan' : 'Lainnya'} · {entry.phase === 'PIPELINE' ? 'Pipeline' : 'Sebelum RAC'}</strong><small>{formatDate(entry.follow_up_date)} · Petugas {entry.created_by}</small><p>{entry.result}</p>{entry.next_step && <small>Berikutnya: {entry.next_step}{entry.next_follow_up_date ? ` · ${formatDate(entry.next_follow_up_date)}` : ''}</small>}</div></div>) : <p className="credit-inline-help">Belum ada follow-up tercatat.</p>}</section>
        </div>}
        <DialogFooter><Button variant="outline" onClick={() => setDetailOpen(false)}>Tutup</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
