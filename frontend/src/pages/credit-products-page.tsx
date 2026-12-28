import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { LoaderCircle, PackageOpen, Pencil, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { appContext } from '@/lib/app-context'
import { CreditWorkflowError } from '@/lib/credit-workflow-api'
import { loadCreditProducts, saveCreditProduct, type CreditProduct } from '@/lib/credit-products-api'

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
          {filtered.map((product) => <article key={product.id} className="credit-product-card flex min-w-0 flex-col gap-3 rounded-xl border px-4 py-4 sm:flex-row sm:items-center sm:gap-5 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><span>Kode produk</span><span className="font-mono text-foreground">{product.product_code}</span></div>
              <strong className="block text-sm font-medium">{product.product_name}</strong>
              <span className="mt-1 block text-sm text-muted-foreground">{product.description || 'Tidak ada keterangan'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t pt-3 sm:justify-end sm:border-0 sm:pt-0">
              <Button type="button" size="sm" variant="outline" onClick={() => startEdit(product)} aria-label={`Edit ${product.product_name}`}><Pencil size={14} />Edit</Button>
              <div className="flex items-center gap-2.5">
                <span className="min-w-[58px] text-right text-sm text-muted-foreground">{Boolean(Number(product.is_active)) ? 'Aktif' : 'Nonaktif'}</span>
                <button type="button" role="switch" aria-checked={Boolean(Number(product.is_active))} aria-label={`${Boolean(Number(product.is_active)) ? 'Nonaktifkan' : 'Aktifkan'} ${product.product_name}`} disabled={statusSavingId === product.id} onClick={() => void toggleStatus(product, !Boolean(Number(product.is_active)))} className={`credit-product-switch${Boolean(Number(product.is_active)) ? ' is-active' : ''}`}>
                  <span aria-hidden="true" />
                </button>
              </div>
            </div>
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
