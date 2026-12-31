import { useState } from 'react'
import { Check, CircleAlert, FileText, LoaderCircle, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { appContext } from '@/lib/app-context'
import { approveCreditCollection, submitCreditCollection, updateCreditCollectionItem, type CreditCollectionItem, type CreditCollectionPackage } from '@/lib/credit-workflow-api'

type Props = {
  referralId: number
  items: CreditCollectionItem[]
  pack: CreditCollectionPackage
  canWork: boolean
  canReview: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onUpdated: () => Promise<void>
}

const basePath = (appContext?.basePath || '').replace(/\/$/, '')

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Berkas gagal dibaca.'))
    reader.onerror = () => reject(new Error('Berkas gagal dibaca.'))
    reader.readAsDataURL(file)
  })
}

function stateLabel(status: CreditCollectionItem['item_status']) {
  return ({ BELUM_DIMINTA: 'Belum diminta', DIMINTA: 'Diminta', DITERIMA: 'Diterima', VALID: 'Valid', PERLU_PERBAIKAN: 'Perlu perbaikan', TIDAK_BERLAKU: 'Tidak berlaku' })[status]
}

export function CreditCollectionPanel({ referralId, items, pack, canWork, canReview, open, onOpenChange, onUpdated }: Props) {
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState<Record<number, string>>(() => Object.fromEntries(items.map((item) => [item.id, item.value_text || ''])))
  const [notes, setNotes] = useState<Record<number, string>>(() => Object.fromEntries(items.map((item) => [item.id, item.ao_note || item.review_note || ''])))
  const [files, setFiles] = useState<Record<number, File | null>>({})
  const [expandedItems, setExpandedItems] = useState<Record<number, boolean>>({})
  const isSubmitted = Boolean(pack.submitted_at && !pack.approved_at)
  const isLocked = isSubmitted || Boolean(pack.approved_at)
  const required = items.filter((item) => Boolean(Number(item.is_required)))
  const readyToSubmit = required.every((item) => item.item_status === 'DITERIMA' || item.item_status === 'VALID' || item.item_status === 'TIDAK_BERLAKU')

  async function mutate(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    try { await action(); await onUpdated(); toast.success(success); return true }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Pembaruan gagal.'); return false }
    finally { setBusy(false) }
  }

  async function saveItem(item: CreditCollectionItem, itemStatus: 'DIMINTA' | 'DITERIMA') {
    const file = files[item.id]
    if (itemStatus === 'DITERIMA' && item.requirement_type === 'DATA' && !values[item.id]?.trim()) {
      toast.error('Isi data yang diminta sebelum menandai diterima.')
      return
    }
    if (itemStatus === 'DITERIMA' && item.requirement_type === 'BERKAS' && !file && !item.file_path) {
      toast.error('Lampirkan berkas sebelum menandai diterima.')
      return
    }
    const saved = await mutate(async () => updateCreditCollectionItem(basePath, {
      referral_id: referralId,
      item_id: item.id,
      item_status: itemStatus,
      value_text: values[item.id] || '',
      ao_note: notes[item.id] || '',
      ...(file ? { file_base64: await fileToDataUrl(file), file_name: file.name, mime_type: file.type } : {}),
    }), itemStatus === 'DIMINTA' ? 'Status permintaan disimpan.' : 'Item pengumpulan disimpan.')
    if (saved) setExpandedItems((current) => ({ ...current, [item.id]: false }))
  }

  function review(item: CreditCollectionItem, action: 'VALID' | 'PERLU_PERBAIKAN' | 'TIDAK_BERLAKU') {
    const reviewNote = notes[item.id]?.trim() || ''
    if (action !== 'VALID' && !reviewNote) { toast.error('Tulis alasan pada catatan review terlebih dahulu.'); return }
    void mutate(() => updateCreditCollectionItem(basePath, { referral_id: referralId, item_id: item.id, action, review_note: reviewNote }), action === 'VALID' ? 'Berkas ditandai valid.' : action === 'PERLU_PERBAIKAN' ? 'Item dikembalikan untuk diperbaiki.' : 'Item ditandai tidak berlaku.')
  }

  return <Dialog open={open} onOpenChange={(nextOpen) => !busy && onOpenChange(nextOpen)}>
      <DialogContent className="credit-collection-workspace-dialog">
        <DialogHeader className="credit-collection-workspace-header"><DialogTitle>Pengumpulan berkas dan data</DialogTitle><DialogDescription>{pack.product_name} · kebutuhan {pack.requested_amount ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(pack.requested_amount)) : 'belum dicatat'}</DialogDescription></DialogHeader>
        <div className="credit-collection-summary">
          <div className="credit-collection-summary-bottom"><span>{required.filter((item) => ['DITERIMA', 'VALID', 'TIDAK_BERLAKU'].includes(item.item_status)).length} dari {required.length} persyaratan wajib diterima</span></div>
          {pack.approved_at && <p className="credit-collection-summary-state is-approved"><Check size={15} />Paket disetujui. Prospek siap dinilai RAC.</p>}
          {!pack.approved_at && isSubmitted && <p className="credit-collection-summary-state"><LoaderCircle size={15} />Paket dikirim untuk review{pack.return_note ? ` · ${pack.return_note}` : ''}</p>}
          {!isSubmitted && !pack.approved_at && pack.returned_at && <p className="credit-collection-summary-state is-returned"><CircleAlert size={15} />Paket dikembalikan. Perlu perbaikan sebelum dikirim ulang.</p>}
        </div>
        {pack.approved_at ? <div className="credit-collection-callout is-approved"><Check size={16} /><span>Paket disetujui. Prospek siap dinilai RAC.</span></div>
          : isSubmitted ? <div className="credit-collection-callout"><LoaderCircle size={16} /><span>Paket dikirim untuk review{pack.return_note ? ` · ${pack.return_note}` : ''}</span></div>
            : pack.returned_at && <div className="credit-collection-callout is-returned"><CircleAlert size={16} /><span>Paket dikembalikan. Perbaiki item yang diminta, lalu kirim ulang.</span></div>}
        <div className="credit-collection-items">
          {items.map((item) => {
            const isOpen = Boolean(expandedItems[item.id])
            const isReceived = ['DITERIMA', 'VALID'].includes(item.item_status)
            return <article key={item.id} className="credit-collection-item">
              <div className="credit-collection-item-heading"><span className="credit-collection-item-icon">{item.requirement_type === 'BERKAS' ? <FileText size={16} /> : <Check size={16} />}</span><div><strong>{item.requirement_name}</strong><small>{item.requirement_type === 'BERKAS' ? 'Berkas' : 'Data'}{Boolean(Number(item.is_required)) ? ' · Wajib' : ' · Opsional'}{item.guidance ? ` · ${item.guidance}` : ''}</small></div><span className={`credit-collection-status is-${item.item_status.toLowerCase()}`}>{stateLabel(item.item_status)}</span>
                {canWork && !isLocked && <div className="credit-collection-row-actions"><Button type="button" size="sm" variant={isReceived ? 'ghost' : 'outline'} onClick={() => setExpandedItems((current) => ({ ...current, [item.id]: !current[item.id] }))}>{isOpen ? 'Tutup' : isReceived ? 'Lihat atau ubah' : item.requirement_type === 'BERKAS' ? 'Unggah berkas' : 'Isi data'}</Button></div>}
              </div>
              {item.file_path && <a className="credit-collection-file" href={`${basePath}/index.php?url=api/index&action=credit_workflow_collection_file&item_id=${item.id}`} target="_blank" rel="noreferrer"><FileText size={14} />{item.file_name || 'Lihat berkas'}</a>}
              {item.review_note && <p className="credit-collection-review-note">Catatan peninjau: {item.review_note}</p>}
              {canWork && !isLocked && isOpen && <div className="credit-collection-item-fields">
                {item.requirement_type === 'BERKAS' ? <div className="credit-field"><Label htmlFor={`credit-collection-file-${item.id}`}>Lampirkan PDF, JPG, atau PNG</Label><Input id={`credit-collection-file-${item.id}`} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setFiles((current) => ({ ...current, [item.id]: event.target.files?.[0] || null }))} /></div> : <div className="credit-field"><Label htmlFor={`credit-collection-value-${item.id}`}>Data yang diminta</Label><Textarea id={`credit-collection-value-${item.id}`} rows={2} value={values[item.id] || ''} onChange={(event) => setValues((current) => ({ ...current, [item.id]: event.target.value }))} /></div>}
                <div className="credit-field"><Label htmlFor={`credit-collection-note-${item.id}`}>Catatan AO <span>(opsional)</span></Label><Input id={`credit-collection-note-${item.id}`} value={notes[item.id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Catatan singkat" /></div>
                <div className="credit-collection-item-actions"><Button type="button" size="sm" disabled={busy} onClick={() => void saveItem(item, 'DITERIMA')}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Upload size={14} />}Simpan diterima</Button></div>
              </div>}
              {canReview && isSubmitted && <div className="credit-collection-review"><div className="credit-field"><Label htmlFor={`credit-collection-review-${item.id}`}>Catatan review <span>(wajib jika dikembalikan)</span></Label><Input id={`credit-collection-review-${item.id}`} value={notes[item.id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Tulis alasan bila perlu perbaikan" /></div><div className="credit-collection-item-actions"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => review(item, 'PERLU_PERBAIKAN')}>Perlu perbaikan</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => review(item, 'TIDAK_BERLAKU')}>Tidak berlaku</Button><Button type="button" size="sm" disabled={busy} onClick={() => review(item, 'VALID')}><Check size={14} />Valid</Button></div></div>}
            </article>
          })}
          {!items.length && <p className="credit-inline-help">Master produk ini belum memiliki persyaratan. Tambahkan checklist di Master Produk sebelum paket dapat dikirim.</p>}
        </div>
        {canWork && !isLocked && <DialogFooter className="credit-collection-workspace-footer"><span>{required.filter((item) => ['DITERIMA', 'VALID', 'TIDAK_BERLAKU'].includes(item.item_status)).length} dari {required.length} persyaratan wajib siap direview</span><Button type="button" disabled={busy || !readyToSubmit || !items.length} onClick={() => void mutate(() => submitCreditCollection(basePath, referralId), 'Paket berkas dikirim untuk review.')}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : null}Kirim untuk review</Button></DialogFooter>}
        {canReview && isSubmitted && <DialogFooter className="credit-collection-workspace-footer"><span>Review semua item wajib, lalu setujui paket untuk membuka RAC.</span><Button type="button" disabled={busy || required.some((item) => !['VALID', 'TIDAK_BERLAKU'].includes(item.item_status))} onClick={() => void mutate(() => approveCreditCollection(basePath, referralId), 'Paket berkas disetujui.')}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Setujui paket</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
}
