import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, LoaderCircle, Phone } from 'lucide-react'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import type { CreditFollowUpDraft } from '@/lib/credit-workflow-api'
import { appContext } from '@/lib/app-context'
import { loadCreditProducts, type CreditProduct } from '@/lib/credit-products-api'

type CreditFollowUpSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  customerName: string
  phaseLabel: string
  followUpNumber: number
  initialValue: CreditFollowUpDraft
  saving: boolean
  onSubmit: (value: CreditFollowUpDraft) => Promise<void>
}

const methodOptions = [
  { value: 'TELEPON', label: 'Telepon' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'KUNJUNGAN', label: 'Kunjungan' },
  { value: 'LAINNYA', label: 'Lainnya' },
]
const interestOptions = [
  { value: 'BERMINAT', label: 'Berminat' },
  { value: 'MEMPERTIMBANGKAN', label: 'Masih mempertimbangkan' },
  { value: 'TIDAK_BERMINAT', label: 'Tidak berminat' },
  { value: 'BELUM_DIKETAHUI', label: 'Belum diketahui' },
]
const agreementOptions = [
  { value: 'BELUM_DIPUTUSKAN', label: 'Belum ada keputusan' },
  { value: 'SEPAKAT', label: 'Sepakat lanjut' },
  { value: 'TIDAK_SEPAKAT', label: 'Tidak sepakat lanjut' },
]

export function CreditFollowUpSheet({ open, onOpenChange, customerName, phaseLabel, followUpNumber, initialValue, saving, onSubmit }: CreditFollowUpSheetProps) {
  const [draft, setDraft] = useState<CreditFollowUpDraft>(initialValue)
  const [products, setProducts] = useState<CreditProduct[]>([])
  const [productsLoading, setProductsLoading] = useState(false)

  useEffect(() => {
    if (open) setDraft({ ...initialValue })
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true
    setProductsLoading(true)
    void loadCreditProducts((appContext?.basePath || '').replace(/\/$/, ''))
      .then((items) => { if (active) setProducts(items.filter((item) => Boolean(Number(item.is_active)))) })
      .catch(() => { if (active) setProducts([]) })
      .finally(() => { if (active) setProductsLoading(false) })
    return () => { active = false }
  }, [open])

  const productOptions = useMemo(() => {
    const options = products.map((item) => ({ value: item.product_name, label: item.product_name }))
    if (draft.product_name && !options.some((item) => item.value === draft.product_name)) {
      options.unshift({ value: draft.product_name, label: `${draft.product_name} · produk lama` })
    }
    return options
  }, [draft.product_name, products])

  function formatAmount(value: string) { return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit({ ...draft, result: draft.result.trim(), product_name: draft.product_name.trim(), next_step: draft.next_step.trim() })
  }

  const today = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

  return <Sheet open={open} onOpenChange={(nextOpen) => { if (!saving) onOpenChange(nextOpen) }}>
    <SheetContent side="right" className="credit-followup-sheet">
      <SheetHeader className="credit-followup-sheet-header">
        <div className="credit-followup-sheet-heading-icon"><Phone size={17} /></div>
        <div>
          <SheetTitle>Catat follow-up</SheetTitle>
          <SheetDescription>{customerName} · {phaseLabel}</SheetDescription>
        </div>
        <span className="credit-followup-count">Follow-up {followUpNumber}</span>
      </SheetHeader>
      <form className="credit-followup-sheet-form" onSubmit={submit}>
        <div className="credit-followup-date"><CalendarDays size={15} /><span>{today}</span><small>Tanggal dan pencatat tersimpan otomatis</small></div>
        <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Kontak</strong><span>Bagaimana Anda menghubungi calon debitur?</span></div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-method">Metode</Label>
            <FilterMenuSelect id="credit-follow-up-method" value={draft.method} onValueChange={(method) => setDraft({ ...draft, method: method as CreditFollowUpDraft['method'] })} ariaLabel="Pilih metode follow-up" searchable searchPlaceholder="Cari metode…" className="credit-followup-select" options={methodOptions} />
          </div>
        </section>
        <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Respons calon debitur</strong><span>Catat minat dan produk yang dibicarakan.</span></div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-amount">Plafond kebutuhan <span>Opsional</span></Label>
            <Input id="credit-follow-up-amount" inputMode="numeric" value={formatAmount(draft.requested_amount || '')} onChange={(event) => setDraft({ ...draft, requested_amount: event.target.value.replace(/\D/g, '') })} placeholder="Contoh: 50.000.000" />
            <small>Perkiraan dari percakapan, bukan plafon yang disetujui bank.</small>
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-interest">Minat saat ini</Label>
            <FilterMenuSelect id="credit-follow-up-interest" value={draft.interest_status} onValueChange={(interest_status) => setDraft({ ...draft, interest_status: interest_status as CreditFollowUpDraft['interest_status'] })} ariaLabel="Pilih tingkat minat calon debitur" searchable searchPlaceholder="Cari status minat…" className="credit-followup-select" options={interestOptions} />
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-product">Produk yang dibahas <span>Opsional</span></Label>
            <FilterMenuSelect id="credit-follow-up-product" value={draft.product_name} onValueChange={(product_name) => setDraft({ ...draft, product_name })} ariaLabel="Pilih produk yang dibahas" placeholder={productsLoading ? 'Memuat produk…' : 'Pilih produk'} searchable searchPlaceholder="Cari nama produk…" className="credit-followup-select" options={productOptions} />
            {!productsLoading && products.length === 0 && <small>Belum ada produk aktif di Master Produk.</small>}
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-agreement">Keputusan calon debitur</Label>
            <FilterMenuSelect id="credit-follow-up-agreement" value={draft.agreement_status} onValueChange={(agreement_status) => setDraft({ ...draft, agreement_status: agreement_status as CreditFollowUpDraft['agreement_status'] })} ariaLabel="Pilih keputusan calon debitur" searchable searchPlaceholder="Cari keputusan…" className="credit-followup-select" options={agreementOptions} />
            <small>Sepakat berarti bersedia melanjutkan proses pengajuan, belum berarti kredit sudah cair.</small>
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-result">Catatan percakapan</Label>
            <Textarea id="credit-follow-up-result" rows={3} maxLength={2000} value={draft.result} onChange={(event) => setDraft({ ...draft, result: event.target.value })} placeholder="Tuliskan respons atau hal penting dari percakapan." required />
          </div>
        </section>
        <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Tindak lanjut berikutnya</strong><span>Isi jika masih perlu menghubungi kembali.</span></div>
          <div className="credit-followup-next-grid">
            <div className="credit-field"><Label htmlFor="credit-follow-up-next-step">Rencana</Label><Input id="credit-follow-up-next-step" value={draft.next_step} onChange={(event) => setDraft({ ...draft, next_step: event.target.value })} maxLength={255} placeholder="Contoh: kirim simulasi angsuran" /></div>
            <div className="credit-field"><Label htmlFor="credit-follow-up-next-date">Jadwal</Label><Input id="credit-follow-up-next-date" type="date" value={draft.next_follow_up_date} onChange={(event) => setDraft({ ...draft, next_follow_up_date: event.target.value })} /></div>
          </div>
        </section>
        <SheetFooter className="credit-followup-sheet-footer">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Batal</Button>
          <Button type="submit" disabled={saving || !draft.result.trim()}>{saving ? <><LoaderCircle size={15} className="credit-spinner" />Menyimpan…</> : 'Simpan follow-up'}</Button>
        </SheetFooter>
      </form>
    </SheetContent>
  </Sheet>
}
