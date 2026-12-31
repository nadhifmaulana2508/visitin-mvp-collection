import { useRef, useState, type FormEvent } from 'react'
import { Check, CheckCircle2, ChevronDown, FileText, LoaderCircle, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PillBadge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { uploadCreditPipelineAnalysis, uploadCreditPipelineCommittee, type CreditPipelineAnalysis, type CreditPipelineCommittee } from '@/lib/credit-workflow-api'

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Berkas tidak dapat dibaca.'))
    reader.onerror = () => reject(new Error('Berkas tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

type Props = {
  referralId: number
  surveyCompletedAt: string | null
  surveyFollowUpCount: number
  analysis: CreditPipelineAnalysis | null
  committee: CreditPipelineCommittee | null
  canCompleteSurvey: boolean
  surveySaving: boolean
  canUpload: boolean
  basePath: string
  onCompleteSurvey: () => void
  onUpdated: () => Promise<void>
}

type DocumentKind = 'analysis' | 'committee'

export function CreditPipelineProgressPanel({ referralId, surveyCompletedAt, surveyFollowUpCount, analysis, committee, canCompleteSurvey, surveySaving, canUpload, basePath, onCompleteSurvey, onUpdated }: Props) {
  const [documentKind, setDocumentKind] = useState<DocumentKind>('analysis')
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const title = documentKind === 'analysis' ? 'hasil analisis' : 'hasil komite'
  const currentDocument = documentKind === 'analysis' ? analysis : committee
  const surveyDone = Boolean(surveyCompletedAt)

  function openUpload(kind: DocumentKind) {
    setDocumentKind(kind)
    setFile(null)
    setNote('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return
    setBusy(true)
    try {
      const body = { referral_id: referralId, file_base64: await fileToDataUrl(file), file_name: file.name, mime_type: file.type }
      if (documentKind === 'analysis') await uploadCreditPipelineAnalysis(basePath, { ...body, analysis_note: note.trim() })
      else await uploadCreditPipelineCommittee(basePath, { ...body, committee_note: note.trim() })
      toast.success(`${title[0].toUpperCase()}${title.slice(1)} berhasil diunggah`)
      setOpen(false)
      setFile(null)
      setNote('')
      if (fileInputRef.current) fileInputRef.current.value = ''
      await onUpdated()
    } catch (error) {
      toast.error(`${title[0].toUpperCase()}${title.slice(1)} gagal diunggah`, { description: error instanceof Error ? error.message : 'Coba lagi.' })
    } finally {
      setBusy(false)
    }
  }

  function documentStep(kind: DocumentKind, document: CreditPipelineAnalysis | CreditPipelineCommittee | null, number: number, ready: boolean) {
    const label = kind === 'analysis' ? 'Hasil analisis' : 'Hasil komite'
    const noteText = document ? ('analysis_note' in document ? document.analysis_note : document.committee_note) : null
    const stepState = document ? 'done' : ready ? 'current' : 'waiting'
    const fileHref = document && kind === 'analysis'
      ? `${basePath}/index.php?url=api/index&action=credit_workflow_pipeline_analysis_file&analysis_id=${'id' in document ? document.id : ''}`
      : `${basePath}/index.php?url=api/index&action=credit_workflow_pipeline_committee_file&referral_id=${referralId}`
    return <li key={kind} className={`credit-pipeline-substep is-${stepState}`}>
      <span className="credit-pipeline-substep-marker">{stepState === 'done' ? <Check size={14} /> : number}</span>
      <div className="credit-pipeline-substep-content">
        <div className="credit-pipeline-substep-heading"><strong>{label}</strong><PillBadge tone={document ? 'success' : ready ? 'info' : 'neutral'}>{document ? 'Selesai' : ready ? 'Sedang berjalan' : 'Menunggu'}</PillBadge></div>
        {document ? <div className="credit-pipeline-document-detail">
          <a href={fileHref} target="_blank" rel="noreferrer"><FileText size={14} />{document.file_name}</a>
          <small>{document.uploaded_by_name || document.uploaded_by} · {new Date(document.uploaded_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</small>
          {noteText && <p>{noteText}</p>}
        </div> : <p>{kind === 'analysis' ? 'Kabid Pemasaran mengunggah hasil analisis.' : ready ? 'Kabid Pemasaran mengunggah hasil komite.' : 'Menunggu hasil analisis diunggah.'}</p>}
        {canUpload && ready && <Button type="button" variant={document ? 'outline' : 'default'} size="sm" onClick={() => openUpload(kind)}><Upload size={14} />{document ? 'Ganti berkas' : `Unggah ${kind === 'analysis' ? 'hasil analisis' : 'hasil komite'}`}</Button>}
      </div>
    </li>
  }

  return <section className="credit-record-section credit-pipeline-progress">
    <details className="credit-pipeline-accordion">
      <summary><span>Detail tahapan pipeline</span><span className="credit-pipeline-accordion-icon"><ChevronDown size={14} aria-hidden="true" /></span></summary>
      <ol className="credit-pipeline-subtrack">
        <li className={`credit-pipeline-substep is-${surveyDone ? 'done' : 'current'}`}>
          <span className="credit-pipeline-substep-marker">{surveyDone ? <Check size={14} /> : 1}</span>
          <div className="credit-pipeline-substep-content">
            <div className="credit-pipeline-substep-heading"><strong>Survei oleh AO</strong><PillBadge tone={surveyDone ? 'success' : 'info'}>{surveyDone ? 'Selesai' : 'Sedang berjalan'}</PillBadge></div>
            <p>{surveyDone ? `Survei diakhiri ${new Date(surveyCompletedAt as string).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.` : `${surveyFollowUpCount} tindak lanjut pipeline tercatat.`}</p>
            {!surveyDone && canCompleteSurvey && <Button type="button" size="sm" className="credit-pipeline-end-survey-button" onClick={onCompleteSurvey} disabled={surveySaving || surveyFollowUpCount === 0}>{surveySaving ? <LoaderCircle size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}Akhiri fase survei</Button>}
            {!surveyDone && surveyFollowUpCount === 0 && <small>Catat minimal satu tindak lanjut pipeline untuk mengakhiri survei.</small>}
          </div>
        </li>
        {documentStep('analysis', analysis, 2, surveyDone)}
        {documentStep('committee', committee, 3, Boolean(analysis))}
      </ol>
    </details>
    <Dialog open={open} onOpenChange={(nextOpen) => !busy && setOpen(nextOpen)}>
      <DialogContent className="credit-workflow-dialog credit-pipeline-analysis-dialog">
        <DialogHeader><DialogTitle>Unggah {title}</DialogTitle><DialogDescription>{currentDocument ? 'Berkas terbaru akan menggantikan berkas sebelumnya.' : 'Pilih berkas hasil proses untuk disimpan di Pipeline Kredit.'}</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="credit-pipeline-analysis-form">
          <div className="credit-field"><Label htmlFor="credit-pipeline-analysis-file">Berkas {title}</Label><Input ref={fileInputRef} id="credit-pipeline-analysis-file" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => setFile(event.target.files?.[0] || null)} required /><small>PDF, JPG, atau PNG · maksimal 8 MB.</small></div>
          <div className="credit-field"><Label htmlFor="credit-pipeline-analysis-note">Catatan <span>Opsional</span></Label><Textarea id="credit-pipeline-analysis-note" rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tambahkan ringkasan atau konteks hasil proses." /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>Batal</Button><Button type="submit" disabled={busy || !file}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}Simpan {title}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </section>
}
