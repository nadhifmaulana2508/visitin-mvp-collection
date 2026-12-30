import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ChevronDown, LoaderCircle, PackageOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { appContext } from '@/lib/app-context'
import { CreditWorkflowError } from '@/lib/credit-workflow-api'
import { loadCreditProductRequirements, loadCreditProducts, saveCreditProduct, saveCreditProductRequirement, type CreditProduct, type CreditProductRequirement } from '@/lib/credit-products-api'

const emptyDraft = { product_code: '', product_name: '', description: '', is_active: true }

export function CreditProductsPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [products, setProducts] = useState<CreditProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusSavingId, setStatusSavingId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CreditProduct | null>(null)
  const [draft, setDraft] = useState(emptyDraft)
  const [error, setError] = useState('')
  const [expandedProduct, setExpandedProduct] = useState<number | null>(null)
  const [requirements, setRequirements] = useState<Record<number, CreditProductRequirement[]>>({})
  const [requirementsLoading, setRequirementsLoading] = useState<number | null>(null)
  const [requirementDraft, setRequirementDraft] = useState({ requirement_name: '', requirement_type: 'BERKAS' as 'BERKAS' | 'DATA', guidance: '', is_required: true })
  const [requirementSaving, setRequirementSaving] = useState(false)
  const [editingRequirement, setEditingRequirement] = useState<number | null>(null)

  async function refresh() {
    setLoading(true)
    try { setProducts(await loadCreditProducts(basePath)) }
    catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Master Produk gagal dimuat.') }
    finally { setLoading(false) }
  }

  useEffect(() => { void refresh() }, [basePath])

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('id')
    if (!needle) return products
    return products.filter((item) => [item.product_code, item.product_name, item.description].some((value) => String(value || '').toLocaleLowerCase('id').includes(needle)))
  }, [products, search])

  function startCreate() {
    setEditing(null)
    setDraft(emptyDraft)
    setError('')
    setOpen(true)
  }

  function startEdit(product: CreditProduct) {
    setEditing(product)
    setDraft({ product_code: product.product_code, product_name: product.product_name, description: product.description || '', is_active: Boolean(Number(product.is_active)) })
    setError('')
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const saved = await saveCreditProduct(basePath, { ...draft, id: editing?.id })
      setProducts((current) => editing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current])
      setOpen(false)
      toast.success(editing ? 'Produk diperbarui.' : 'Produk ditambahkan.')
    } catch (reason) {
      const message = reason instanceof CreditWorkflowError || reason instanceof Error ? reason.message : 'Produk gagal disimpan.'
      setError(message)
    } finally { setSaving(false) }
  }

  async function toggleStatus(product: CreditProduct, isActive: boolean) {
    setStatusSavingId(product.id)
    try {
      const saved = await saveCreditProduct(basePath, {
        id: product.id,
        product_code: product.product_code,
        product_name: product.product_name,
        description: product.description || '',
        is_active: isActive,
      })
      setProducts((current) => current.map((item) => item.id === saved.id ? saved : item))
      toast.success(isActive ? 'Produk diaktifkan.' : 'Produk dinonaktifkan.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Status produk gagal diubah.')
    } finally { setStatusSavingId(null) }
  }

  async function toggleRequirements(productId: number) {
    if (expandedProduct === productId) { setExpandedProduct(null); return }
    setExpandedProduct(productId)
    if (requirements[productId]) return
    setRequirementsLoading(productId)
    try {
      const loaded = await loadCreditProductRequirements(basePath, productId)
      setRequirements((current) => ({ ...current, [productId]: loaded }))
    }
    catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Persyaratan produk gagal dimuat.') }
    finally { setRequirementsLoading(null) }
  }

  async function addRequirement(event: FormEvent<HTMLFormElement>, productId: number) {
    event.preventDefault()
    if (!requirementDraft.requirement_name.trim()) return
    setRequirementSaving(true)
    try {
      const saved = await saveCreditProductRequirement(basePath, { ...requirementDraft, product_id: productId, is_required: requirementDraft.is_required, is_active: true, ...(editingRequirement ? { id: editingRequirement } : {}) })
      setRequirements((current) => ({ ...current, [productId]: editingRequirement ? (current[productId] || []).map((item) => item.id === saved.id ? saved : item) : [...(current[productId] || []), saved] }))
      setRequirementDraft({ requirement_name: '', requirement_type: 'BERKAS', guidance: '', is_required: true })
      setEditingRequirement(null)
      toast.success(editingRequirement ? 'Persyaratan diperbarui.' : 'Persyaratan ditambahkan.')
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Persyaratan gagal disimpan.') }
    finally { setRequirementSaving(false) }
  }

  async function removeRequirement(requirement: CreditProductRequirement) {
    try {
      const saved = await saveCreditProductRequirement(basePath, { ...requirement, is_active: false })
      setRequirements((current) => ({ ...current, [requirement.product_id]: (current[requirement.product_id] || []).map((item) => item.id === saved.id ? saved : item) }))
      toast.success('Persyaratan dinonaktifkan.')
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Persyaratan gagal diperbarui.') }
  }

  return <div className="page-stack">
    <PageHeader title="Master Produk" description="Kelola daftar produk kredit yang dapat dipilih saat AO mencatat follow-up." />
    <section aria-label="Daftar produk kredit" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari kode atau nama produk" className="pl-9" aria-label="Cari produk" />
        </div>
        <Button type="button" onClick={startCreate}><Plus size={16} />Tambah produk</Button>
      </div>
      {loading ? <div className="flex min-h-40 items-center justify-center gap-2 rounded-xl bg-muted/35 text-sm text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />Memuat produk…</div>
        : filtered.length ? <div className="grid gap-2.5">
          {filtered.map((product) => <article key={product.id} className="credit-product-card flex min-w-0 flex-col gap-3 rounded-xl border px-4 py-4 sm:px-5">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><span>Kode produk</span><span className="font-mono text-foreground">{product.product_code}</span></div>
              <strong className="block text-sm font-medium">{product.product_name}</strong>
              <span className="mt-1 block text-sm text-muted-foreground">{product.description || 'Tidak ada keterangan'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t pt-3 sm:justify-end sm:border-0 sm:pt-0">
              <Button type="button" size="sm" variant="outline" onClick={() => startEdit(product)} aria-label={`Edit ${product.product_name}`}><Pencil size={14} />Edit</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void toggleRequirements(product.id)} aria-expanded={expandedProduct === product.id}><ChevronDown size={14} className={expandedProduct === product.id ? 'rotate-180 transition-transform' : 'transition-transform'} />Persyaratan</Button>
              <div className="flex items-center gap-2.5">
                <span className="min-w-[58px] text-right text-sm text-muted-foreground">{Boolean(Number(product.is_active)) ? 'Aktif' : 'Nonaktif'}</span>
                <button type="button" role="switch" aria-checked={Boolean(Number(product.is_active))} aria-label={`${Boolean(Number(product.is_active)) ? 'Nonaktifkan' : 'Aktifkan'} ${product.product_name}`} disabled={statusSavingId === product.id} onClick={() => void toggleStatus(product, !Boolean(Number(product.is_active)))} className={`credit-product-switch${Boolean(Number(product.is_active)) ? ' is-active' : ''}`}>
                  <span aria-hidden="true" />
                </button>
              </div>
            </div>
            </div>
            {expandedProduct === product.id && <section className="credit-product-requirements mt-1 grid gap-3 rounded-lg bg-muted/35 p-4" aria-label={`Persyaratan ${product.product_name}`}>
              <div><strong className="text-sm font-medium">Checklist pengumpulan</strong><p className="mt-1 text-xs text-muted-foreground">Disalin ke prospek saat AO memulai pengumpulan berkas.</p></div>
              {requirementsLoading === product.id ? <span className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle size={14} className="animate-spin" />Memuat persyaratan…</span>
                : <div className="grid gap-2">{(requirements[product.id] || []).filter((item) => Boolean(Number(item.is_active))).map((item) => <div key={item.id} className="flex items-center gap-3 rounded-lg bg-background px-3 py-2.5"><span className="min-w-0 flex-1"><strong className="block text-sm font-medium">{item.requirement_name}</strong><small className="text-muted-foreground">{item.requirement_type === 'BERKAS' ? 'Berkas' : 'Data'}{Boolean(Number(item.is_required)) ? ' · Wajib' : ' · Opsional'}{item.guidance ? ` · ${item.guidance}` : ''}</small></span><Button type="button" size="icon" variant="ghost" aria-label={`Edit ${item.requirement_name}`} onClick={() => { setEditingRequirement(item.id); setRequirementDraft({ requirement_name: item.requirement_name, requirement_type: item.requirement_type, guidance: item.guidance || '', is_required: Boolean(Number(item.is_required)) }) }}><Pencil size={14} /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Nonaktifkan ${item.requirement_name}`} onClick={() => void removeRequirement(item)}><Trash2 size={14} /></Button></div>)}{!(requirements[product.id] || []).some((item) => Boolean(Number(item.is_active))) && <p className="text-sm text-muted-foreground">Belum ada persyaratan. Tambahkan checklist untuk produk ini.</p>}</div>}
              <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_130px_minmax(0,1fr)_auto]" onSubmit={(event) => void addRequirement(event, product.id)}>
                <Input value={requirementDraft.requirement_name} onChange={(event) => setRequirementDraft((current) => ({ ...current, requirement_name: event.target.value }))} maxLength={150} placeholder="Nama persyaratan" aria-label="Nama persyaratan" required />
                <select className="h-9 rounded-md border bg-background px-3 text-sm" value={requirementDraft.requirement_type} onChange={(event) => setRequirementDraft((current) => ({ ...current, requirement_type: event.target.value as 'BERKAS' | 'DATA' }))} aria-label="Jenis persyaratan"><option value="BERKAS">Berkas</option><option value="DATA">Data</option></select>
                <Input value={requirementDraft.guidance} onChange={(event) => setRequirementDraft((current) => ({ ...current, guidance: event.target.value }))} maxLength={500} placeholder="Petunjuk (opsional)" aria-label="Petunjuk persyaratan" />
                <Button type="submit" size="sm" disabled={requirementSaving}>{requirementSaving ? <LoaderCircle size={14} className="animate-spin" /> : editingRequirement ? <Pencil size={14} /> : <Plus size={14} />}{editingRequirement ? 'Simpan' : 'Tambah'}</Button>
                {editingRequirement && <Button type="button" size="sm" variant="outline" onClick={() => { setEditingRequirement(null); setRequirementDraft({ requirement_name: '', requirement_type: 'BERKAS', guidance: '', is_required: true }) }}>Batal edit</Button>}
                <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-4"><input type="checkbox" checked={requirementDraft.is_required} onChange={(event) => setRequirementDraft((current) => ({ ...current, is_required: event.target.checked }))} />Wajib sebelum review</label>
              </form>
            </section>}
          </article>)}
          <p className="px-1 pt-1 text-xs text-muted-foreground">Menampilkan {filtered.length} dari {products.length} produk</p>
        </div>
        : <div className="flex min-h-48 flex-col items-center justify-center rounded-xl bg-muted/35 px-5 text-center"><PackageOpen size={23} className="mb-3 text-muted-foreground" /><strong className="text-sm font-medium">{search ? 'Produk tidak ditemukan' : 'Belum ada produk'}</strong><p className="mt-1 max-w-sm text-sm text-muted-foreground">{search ? 'Coba kata pencarian lain.' : 'Tambahkan produk kredit agar AO dapat memilihnya saat mencatat follow-up.'}</p>{!search && <Button type="button" variant="outline" className="mt-4" onClick={startCreate}><Plus size={15} />Tambah produk</Button>}</div>}
    </section>

    <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
      <DialogContent className="credit-product-dialog">
        <DialogHeader className="credit-product-dialog-header"><DialogTitle>{editing ? 'Edit produk' : 'Tambah produk'}</DialogTitle><DialogDescription>Atur identitas produk untuk pilihan follow-up AO.</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="credit-product-dialog-form">
          <div className="credit-product-dialog-fields">
            <div className="grid gap-2"><Label htmlFor="credit-product-code">Kode produk</Label><Input id="credit-product-code" value={draft.product_code} onChange={(event) => setDraft((current) => ({ ...current, product_code: event.target.value.toUpperCase() }))} maxLength={40} required /></div>
            <div className="grid gap-2"><Label htmlFor="credit-product-name">Nama produk</Label><Input id="credit-product-name" value={draft.product_name} onChange={(event) => setDraft((current) => ({ ...current, product_name: event.target.value }))} maxLength={150} required /></div>
            <div className="grid gap-2"><Label htmlFor="credit-product-description">Keterangan <span className="font-normal text-muted-foreground">(opsional)</span></Label><Textarea id="credit-product-description" value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} rows={3} maxLength={500} /></div>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <div className="credit-product-dialog-footer"><Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>Batal</Button><Button type="submit" disabled={saving}>{saving && <LoaderCircle size={15} className="animate-spin" />}{editing ? 'Simpan perubahan' : 'Simpan produk'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </div>
}
