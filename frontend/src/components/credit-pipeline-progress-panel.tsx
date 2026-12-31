import { useEffect, useState, type FormEvent } from 'react'
import { Banknote, Check, CheckCircle2, ChevronDown, LoaderCircle, Phone, Save, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { PillBadge } from '@/components/ui/badge'
import { saveCreditPipelineDecision, saveCreditRealizationAccount, type CreditPipelineDecision, type CreditRealizationMatch, type CreditRealizationMode } from '@/lib/credit-workflow-api'

type Props = {
  referralId: number
  surveyCompletedAt: string | null
  surveyFollowUpCount: number
  analysis: CreditPipelineDecision | null
  committee: CreditPipelineDecision | null
  realizationAccountNo: string | null
  realizationCheckedAt: string | null
  realizationMatch: CreditRealizationMatch | null
  realizationMode?: CreditRealizationMode
  finalOutcome: 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT' | null
  canCompleteSurvey: boolean
  surveySaving: boolean
  canDecide: boolean
  canManageRealization: boolean
  basePath: string
  onAddFollowUp: () => void
  onCompleteSurvey: () => void
  onUpdated: () => Promise<void>
  onSimulationComplete: (status: string) => void
}

type DecisionPhase = 'ANALISIS' | 'KOMITE'

export function CreditPipelineProgressPanel({ referralId, surveyCompletedAt, surveyFollowUpCount, analysis, committee, realizationAccountNo, realizationCheckedAt, realizationMatch, realizationMode = 'UJI_COBA', finalOutcome, canCompleteSurvey, surveySaving, canDecide, canManageRealization, basePath, onAddFollowUp, onCompleteSurvey, onUpdated, onSimulationComplete }: Props) {
  const [decisionPhase, setDecisionPhase] = useState<DecisionPhase | null>(null)
  const [busy, setBusy] = useState(false)
  const [accountNo, setAccountNo] = useState(realizationAccountNo || '')
  const [simulationScenario, setSimulationScenario] = useState<'MATCH_110' | 'MATCH_080' | 'NO_MATCH' | 'API_ERROR'>('MATCH_110')
  const [simulationResult, setSimulationResult] = useState<{ status: string; match: CreditRealizationMatch | null } | null>(null)
  const surveyDone = Boolean(surveyCompletedAt)

  useEffect(() => {
    setAccountNo(realizationAccountNo || '')
    setSimulationResult(null)
  }, [referralId, realizationAccountNo, realizationMode])

  async function saveAccountNo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = accountNo.trim()
    if (!normalized) {
      toast.error('Nomor rekening wajib diisi')
      return
    }
    setBusy(true)
    try {
      const result = await saveCreditRealizationAccount(basePath, { referral_id: referralId, no_rekening: normalized, ...(realizationMode === 'UJI_COBA' ? { simulation_scenario: simulationScenario } : {}) })
      setAccountNo(result.no_rekening)
      if (result.simulation) {
        setSimulationResult({ status: result.check_status, match: result.realization_match })
        onSimulationComplete(result.check_status)
        toast.success('Simulasi selesai', { description: 'Tidak ada data prospek yang diubah.' })
        return
      }
      if (result.check_status === 'MATCHED') toast.success('Realisasi ditemukan', { description: 'Prospek ditutup otomatis sebagai Kredit terjadi.' })
      else if (result.check_status === 'NOT_FOUND') toast.success('Nomor rekening tersimpan', { description: 'Realisasi belum ditemukan. Sistem akan mengecek lagi saat prospek dibuka setelah 24 jam.' })
      else if (result.check_status === 'ERROR') toast.warning('Nomor rekening tersimpan', { description: 'Pengecekan Bank API gagal. Sistem akan mencoba lagi saat prospek dibuka kembali.' })
      else toast.success('Nomor rekening tersimpan')
      await onUpdated()
    } catch (error) {
      toast.error('Nomor rekening gagal disimpan', { description: error instanceof Error ? error.message : 'Coba lagi.' })
    } finally {
      setBusy(false)
    }
  }

  async function saveDecision(decision: 'LOLOS' | 'TIDAK_LOLOS') {
    if (!decisionPhase) return
    setBusy(true)
    const label = decisionPhase === 'ANALISIS' ? 'Hasil analisis' : 'Hasil komite'
    try {
      await saveCreditPipelineDecision(basePath, { referral_id: referralId, phase: decisionPhase, decision })
      toast.success(decision === 'LOLOS' ? `${label} lolos, prospek lanjut` : `${label} tidak lolos, proses dihentikan`)
      setDecisionPhase(null)
      await onUpdated()
    } catch (error) {
      toast.error(`Keputusan ${label.toLowerCase()} gagal disimpan`, { description: error instanceof Error ? error.message : 'Coba lagi.' })
    } finally {
      setBusy(false)
    }
  }

  function decisionStep(phase: DecisionPhase, decision: CreditPipelineDecision | null, number: number, ready: boolean, stopped = false) {
    const label = phase === 'ANALISIS' ? 'Hasil analisis' : 'Hasil komite'
    const rejected = decision?.decision === 'TIDAK_LOLOS'
    const state = decision ? rejected ? 'rejected' : 'done' : stopped ? 'skipped' : ready ? 'current' : 'waiting'
    const status = decision ? rejected ? 'Tidak lolos' : 'Lolos' : stopped ? 'Dilewati' : ready ? 'Sedang berjalan' : 'Menunggu'
    const tone = decision ? rejected ? 'danger' : 'success' : ready ? 'info' : 'neutral'
    return <li key={phase} className={`credit-pipeline-substep is-${state}`}>
      <span className="credit-pipeline-substep-marker">{decision?.decision === 'LOLOS' ? <Check size={14} /> : rejected ? <X size={14} /> : number}</span>
      <div className="credit-pipeline-substep-content">
        <div className="credit-pipeline-substep-heading"><strong>{label}</strong><PillBadge className="credit-pipeline-status-badge" tone={tone}>{status}</PillBadge></div>
        {decision
          ? <><p>{rejected ? `Tidak dilanjutkan karena ${phase === 'ANALISIS' ? 'hasil analisis' : 'hasil komite'} tidak lolos.` : 'Lolos dan dapat dilanjutkan ke tahap berikutnya.'}</p><small>{decision.decided_by_name || decision.decided_by} · {new Date(decision.decided_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</small></>
          : <p>{stopped ? `Tidak dilanjutkan karena ${phase === 'KOMITE' ? 'hasil analisis' : 'tahap sebelumnya'} tidak lolos.` : phase === 'ANALISIS' ? ready ? 'Tentukan apakah hasil analisis lolos.' : 'Menunggu survei AO selesai.' : ready ? 'Tentukan apakah hasil komite lolos.' : 'Menunggu hasil analisis lolos.'}</p>}
        {!decision && canDecide && ready && <Button type="button" size="sm" onClick={() => setDecisionPhase(phase)}>{phase === 'ANALISIS' ? 'Tetapkan hasil analisis' : 'Tetapkan hasil komite'}</Button>}
      </div>
    </li>
  }

  const analysisFailed = analysis?.decision === 'TIDAK_LOLOS'
  const committeePassed = committee?.decision === 'LOLOS'
  const realizationClosed = Boolean(realizationMatch) || finalOutcome === 'KREDIT_TERJADI'
  const displayMatch = realizationMatch || simulationResult?.match || null

  return <section className="credit-record-section credit-pipeline-progress">
    <details className="credit-pipeline-accordion" open>
      <summary><span>Detail tahapan pipeline</span><span className="credit-pipeline-accordion-icon"><ChevronDown size={14} aria-hidden="true" /></span></summary>
      <ol className="credit-pipeline-subtrack">
        <li className={`credit-pipeline-substep is-${surveyDone ? 'done' : 'current'}`}>
          <span className="credit-pipeline-substep-marker">{surveyDone ? <Check size={14} /> : 1}</span>
          <div className="credit-pipeline-substep-content">
            <div className="credit-pipeline-substep-heading"><strong>Survei oleh AO</strong><PillBadge className="credit-pipeline-status-badge" tone={surveyDone ? 'success' : 'info'}>{surveyDone ? 'Selesai' : 'Sedang berjalan'}</PillBadge></div>
            <p>{surveyDone ? `Survei diakhiri ${new Date(surveyCompletedAt as string).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.` : `${surveyFollowUpCount} tindak lanjut pipeline tercatat.`}</p>
            {!surveyDone && canCompleteSurvey && <div className="credit-pipeline-survey-actions"><Button type="button" size="sm" variant="outline" onClick={onAddFollowUp}><Phone size={14} />Catat follow-up</Button><Button type="button" size="sm" className="credit-pipeline-end-survey-button" onClick={onCompleteSurvey} disabled={surveySaving || surveyFollowUpCount === 0}>{surveySaving ? <LoaderCircle size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}Akhiri fase survei</Button></div>}
            {!surveyDone && surveyFollowUpCount === 0 && <small>Catat minimal satu tindak lanjut pipeline untuk mengakhiri survei.</small>}
          </div>
        </li>
        {decisionStep('ANALISIS', analysis, 2, surveyDone)}
        {decisionStep('KOMITE', committee, 3, analysis?.decision === 'LOLOS', analysisFailed)}
      </ol>
    </details>
    {committeePassed && finalOutcome !== 'TIDAK_MENJADI_KREDIT' && <section className={`credit-realization-check${realizationClosed ? ' is-matched' : ''}`}>
      <div className="credit-realization-check-heading">
        <span className="credit-realization-check-icon"><Banknote size={16} /></span>
        <div><strong>Realisasi kredit</strong></div>
        <PillBadge className="credit-realization-status-badge" tone={realizationClosed ? 'success' : realizationMode === 'NONAKTIF' ? 'neutral' : realizationMode === 'UJI_COBA' ? 'warning' : 'info'}>{realizationClosed ? 'Kredit terjadi' : realizationMode === 'NONAKTIF' ? 'Nonaktif' : realizationMode === 'UJI_COBA' ? 'Simulasi' : 'Menunggu realisasi'}</PillBadge>
      </div>
      {displayMatch ? <div className="credit-realization-match">
        {simulationResult?.match && !realizationMatch && <PillBadge tone="warning">Hasil simulasi · bukan data bank</PillBadge>}
        <div><span>Nomor rekening</span><strong>{displayMatch.no_rekening}</strong></div>
        <div><span>Realisasi</span><strong>{displayMatch.tanggal_realisasi || displayMatch.tgl_trans}</strong></div>
        <div><span>Nominal</span><strong>{displayMatch.realisasi_pokok ? `Rp ${new Intl.NumberFormat('id-ID').format(Number(displayMatch.realisasi_pokok))}` : 'Tidak tersedia'}</strong></div>
        <div><span>Produk</span><strong>{displayMatch.nama_produk || 'Tidak tersedia'}</strong></div>
        <small>{simulationResult?.match && !realizationMatch ? `Skenario transaksi ${displayMatch.kode_trans}. Prospek tidak ditutup.` : `Dicocokkan otomatis dari transaksi ${displayMatch.kode_trans} · ${displayMatch.nama_ao || displayMatch.id_peg || 'AO tidak tersedia'}.`}</small>
      </div> : realizationClosed ? <p className="credit-realization-check-note">Prospek sudah ditutup sebagai Kredit terjadi.</p> : realizationMode === 'NONAKTIF' ? <p className="credit-realization-check-note">Pengecekan realisasi sedang dinonaktifkan.</p> : <>
        <form className="credit-realization-account-form" onSubmit={(event) => void saveAccountNo(event)}>
          <label htmlFor={`realization-account-${referralId}`}>{realizationMode === 'UJI_COBA' ? 'Nomor rekening uji' : 'Nomor rekening kredit'}</label>
          <div><Input id={`realization-account-${referralId}`} inputMode="numeric" autoComplete="off" maxLength={50} value={accountNo} onChange={(event) => { setAccountNo(event.target.value); setSimulationResult(null) }} placeholder={realizationMode === 'UJI_COBA' ? 'Contoh: 000000000000' : 'Nomor rekening'} disabled={!canManageRealization || busy} /><Button type="submit" disabled={!canManageRealization || busy || !accountNo.trim()}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}{realizationMode === 'UJI_COBA' ? 'Jalankan simulasi' : realizationAccountNo ? 'Simpan & cek lagi' : 'Simpan & cek'}</Button></div>
        </form>
        {realizationMode === 'UJI_COBA' ? <label className="credit-realization-scenario">Skenario<select value={simulationScenario} onChange={(event) => { setSimulationScenario(event.target.value as typeof simulationScenario); setSimulationResult(null) }}><option value="MATCH_110">Cocok · realisasi baru (110)</option><option value="MATCH_080">Cocok · top up (080)</option><option value="NO_MATCH">Tidak ditemukan</option><option value="API_ERROR">API gagal</option></select></label> : <p className="credit-realization-check-note">{realizationCheckedAt ? `Cek terakhir ${new Date(realizationCheckedAt.replace(' ', 'T')).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · ulang setelah 24 jam.` : 'Cek saat disimpan dan ulang setelah 24 jam.'}</p>}
        {simulationResult && !simulationResult.match && <p className="credit-realization-check-note">{simulationResult.status === 'SIMULATED_ERROR' ? 'Simulasi: API gagal.' : 'Simulasi: realisasi tidak ditemukan.'} Prospek tidak berubah.</p>}
      </>}
    </section>}
    <Dialog open={decisionPhase !== null} onOpenChange={(nextOpen) => !busy && !nextOpen && setDecisionPhase(null)}>
      <DialogContent className="credit-workflow-dialog credit-pipeline-decision-dialog">
        <DialogHeader>
          <DialogTitle>{decisionPhase === 'ANALISIS' ? 'Hasil analisis' : 'Hasil komite'}</DialogTitle>
          <DialogDescription>Pilih apakah prospek lolos dan dapat lanjut ke tahap berikutnya. Jika tidak lolos, proses prospek akan dihentikan.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => void saveDecision('TIDAK_LOLOS')} disabled={busy}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <X size={15} />}Tidak lolos</Button>
          <Button type="button" onClick={() => void saveDecision('LOLOS')} disabled={busy}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Lolos, lanjut</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
