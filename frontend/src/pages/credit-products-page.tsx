import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { LoaderCircle, PackageOpen, Pencil, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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

  return <div className="page-stack">
    <PageHeader title="Master Produk" description="Kelola daftar produk kredit yang dapat dipilih saat AO mencatat follow-up." />
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari kode atau nama produk" className="pl-9" aria-label="Cari produk" />
        </div>
        <Button type="button" onClick={startCreate}><Plus size={16} />Tambah produk</Button>
      </div>
      {loading ? <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />Memuat produk…</div>
        : filtered.length ? <div className="divide-y">
          <div className="hidden grid-cols-[150px_minmax(0,1fr)_110px_60px] gap-4 bg-muted/50 px-5 py-2.5 text-xs font-medium text-muted-foreground sm:grid"><span>Kode</span><span>Produk</span><span>Status</span><span /></div>
          {filtered.map((product) => <div key={product.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[150px_minmax(0,1fr)_110px_60px] sm:items-center sm:gap-4 sm:px-5">
            <span className="font-mono text-xs text-muted-foreground">{product.product_code}</span>
            <div className="min-w-0"><strong className="block text-sm font-medium">{product.product_name}</strong>{product.description && <span className="mt-1 block text-xs text-muted-foreground">{product.description}</span>}</div>
            <span><Badge variant={Boolean(Number(product.is_active)) ? 'secondary' : 'outline'}>{Boolean(Number(product.is_active)) ? 'Aktif' : 'Nonaktif'}</Badge></span>
            <Button type="button" size="icon-sm" variant="ghost" onClick={() => startEdit(product)} aria-label={`Edit ${product.product_name}`} title="Edit produk"><Pencil size={15} /></Button>
          </div>)}
        </div>
        : <div className="flex min-h-48 flex-col items-center justify-center px-5 text-center"><PackageOpen size={23} className="mb-3 text-muted-foreground" /><strong className="text-sm font-medium">{search ? 'Produk tidak ditemukan' : 'Belum ada produk'}</strong><p className="mt-1 max-w-sm text-sm text-muted-foreground">{search ? 'Coba kata pencarian lain.' : 'Tambahkan produk kredit agar AO dapat memilihnya saat mencatat follow-up.'}</p>{!search && <Button type="button" variant="outline" className="mt-4" onClick={startCreate}><Plus size={15} />Tambah produk</Button>}</div>}
      <div className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">{filtered.length} dari {products.length} produk</div>
    </Card>

    <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit produk' : 'Tambah produk'}</DialogTitle><DialogDescription>Nama produk ini akan tersedia sebagai pilihan saat AO mencatat follow-up prospek.</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4">
          <div className="grid gap-2"><Label htmlFor="credit-product-code">Kode produk</Label><Input id="credit-product-code" value={draft.product_code} onChange={(event) => setDraft((current) => ({ ...current, product_code: event.target.value.toUpperCase() }))} maxLength={40} required /></div>
          <div className="grid gap-2"><Label htmlFor="credit-product-name">Nama produk</Label><Input id="credit-product-name" value={draft.product_name} onChange={(event) => setDraft((current) => ({ ...current, product_name: event.target.value }))} maxLength={150} required /></div>
          <div className="grid gap-2"><Label htmlFor="credit-product-description">Keterangan <span className="font-normal text-muted-foreground">(opsional)</span></Label><Textarea id="credit-product-description" value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} rows={3} maxLength={500} /></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.is_active} onCheckedChange={(checked) => setDraft((current) => ({ ...current, is_active: checked === true }))} />Produk aktif dan dapat dipilih</label>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>Batal</Button><Button type="submit" disabled={saving}>{saving && <LoaderCircle size={15} className="animate-spin" />}{editing ? 'Simpan perubahan' : 'Simpan produk'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
}
