import { Fragment, useEffect, useMemo, useState } from 'react'
import { AlertCircle, BriefcaseBusiness, Building2, Check, Info, LoaderCircle, RotateCcw, Save, Search, ShieldCheck, Trash2, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { appContext } from '@/lib/app-context'
import { PageHeader } from '@/components/page-header'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import {
  loadRbacBootstrap,
  loadRbacMatrix,
  bulkDenyRbacPermission,
  bulkGrantRbacPermission,
  resetRbacUsers,
  saveRbacMatrix,
  type RbacBootstrap,
  type RbacMenu,
  type SaveRbacPayload,
} from '@/lib/rbac-api'

type ScopeMode = 'user' | 'role' | 'division' | 'global'
type MatrixStatus = 'idle' | 'loading' | 'ready' | 'error'
type RequestAction = 'save' | 'reset' | 'bulk-delete' | 'bulk-grant' | null

const scopeNotes: Record<Exclude<ScopeMode, 'global'>, string> = {
  user: 'Akses pegawai menampilkan aturan efektif. Simpan untuk membuat override; reset mengembalikan akses ke jabatan dan divisi. Jika beberapa pegawai dipilih, akses pegawai pertama menjadi acuan untuk semua.',
  role: 'Akses jabatan berlaku untuk seluruh pegawai dengan jabatan yang sama. Pengaturan pegawai dapat menimpanya.',
  division: 'Akses divisi menjadi lapisan dasar dan dapat ditimpa oleh pengaturan jabatan atau pegawai. Kantor Cabang · Semua Cabang berlaku untuk seluruh kantor cabang.',
}

const sourceLabels: Record<string, string> = {
  default: 'Mengikuti default jabatan',
  jabatan: 'Akses jabatan tersimpan',
  divisi: 'Akses divisi tersimpan',
  empty: 'Belum ada override divisi',
  effective: 'Menampilkan akses efektif pegawai',
  override: 'Override pegawai aktif',
  global: 'Pengaturan global',
}

const phMappingFeature = 'visitin:page:ph_mapping_progress'

const allBranchScopeUnit = '__visitin_all_branches__'

function divisionLabel(value: string) {
  return value === allBranchScopeUnit ? 'Kantor Cabang · Semua Cabang' : value
}

function sourceLabel(source: string) {
  return sourceLabels[source] || 'Akses tersimpan'
}

function normalizeAccess(value: boolean | number | undefined) {
  return value === true || Number(value) === 1
}

function groupMenus(menus: RbacMenu[]) {
  const groups = new Map<string, RbacMenu[]>()
  for (const menu of menus) {
    const group = menu.module_name || 'Lainnya'
    const items = groups.get(group)
    if (items) items.push(menu)
    else groups.set(group, [menu])
  }
  return [...groups.entries()]
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Permintaan gagal. Coba lagi.'
}

export function RbacAdminPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [bootstrap, setBootstrap] = useState<RbacBootstrap | null>(null)
  const [bootstrapStatus, setBootstrapStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [bootstrapError, setBootstrapError] = useState('')
  const [bootstrapRevision, setBootstrapRevision] = useState(0)
  const [mode, setMode] = useState<ScopeMode>('role')
  const [jobPosition, setJobPosition] = useState('')
  const [division, setDivision] = useState('')
  const [selectedUsers, setSelectedUsers] = useState<string[]>([])
  const [userSearch, setUserSearch] = useState('')
  const [matrixStatus, setMatrixStatus] = useState<MatrixStatus>('idle')
  const [matrixError, setMatrixError] = useState('')
  const [statusText, setStatusText] = useState('Memuat data...')
  const [source, setSource] = useState('default')
  const [permissions, setPermissions] = useState<Record<string, boolean>>({})
  const [persistedPermissions, setPersistedPermissions] = useState<Record<string, boolean>>({})
  const [mappingActions, setMappingActions] = useState({ can_delete: false, can_export: false })
  const [persistedMappingActions, setPersistedMappingActions] = useState({ can_delete: false, can_export: false })
  const [globalMappingActions, setGlobalMappingActions] = useState<{ can_delete: boolean | null; can_export: boolean | null }>({ can_delete: null, can_export: null })
  const [persistedGlobalMappingActions, setPersistedGlobalMappingActions] = useState<{ can_delete: boolean | null; can_export: boolean | null }>({ can_delete: null, can_export: null })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<RequestAction>(null)
  const [matrixRevision, setMatrixRevision] = useState(0)
  const [bulkDenyTarget, setBulkDenyTarget] = useState<RbacMenu | null>(null)
  const [bulkGrantTarget, setBulkGrantTarget] = useState<RbacMenu | null>(null)
  const [globalDeniedFeatures, setGlobalDeniedFeatures] = useState<string[]>([])
  const [globalAllowedFeatures, setGlobalAllowedFeatures] = useState<string[]>([])

  const jobs = bootstrap?.jobs || []
  const divisions = bootstrap?.divisions || []
  const users = bootstrap?.users || []
  const menus = bootstrap?.menus || []
  const groupedMenus = useMemo(() => groupMenus(menus), [menus])
  const visibleUsers = useMemo(() => {
    const needle = userSearch.trim().toLocaleLowerCase('id')
    return users.filter((user) => [user.employee_id, user.full_name, user.job_position, user.unit_kerja, user.branch_name]
      .some((value) => String(value || '').toLocaleLowerCase('id').includes(needle)))
  }, [users, userSearch])
  const primaryUser = selectedUsers[0] || ''
  const selectedUserSet = useMemo(() => new Set(selectedUsers), [selectedUsers])
  const enabledCount = Object.values(permissions).filter(Boolean).length
  const allVisibleUsersSelected = visibleUsers.length > 0 && visibleUsers.every((user) => selectedUserSet.has(user.employee_id))

  useEffect(() => {
    const controller = new AbortController()
    setBootstrapStatus('loading')
    setBootstrapError('')
    setStatusText('Memuat data...')

    loadRbacBootstrap(basePath, controller.signal)
      .then((result) => {
        setBootstrap(result)
        setJobPosition((current) => current || result.jobs[0] || '')
        setDivision((current) => current || result.divisions[0] || '')
        setBootstrapStatus('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setBootstrapError(errorMessage(error))
        setStatusText(errorMessage(error))
        setBootstrapStatus('error')
      })

    return () => controller.abort()
  }, [basePath, bootstrapRevision])

  useEffect(() => {
    if (bootstrapStatus !== 'ready') return

    const selectedScope = mode === 'global' ? 'global' : mode === 'role' ? jobPosition : mode === 'division' ? division : primaryUser
    if (!selectedScope) {
      setPermissions({})
      setPersistedPermissions({})
      setMappingActions({ can_delete: false, can_export: false })
      setPersistedMappingActions({ can_delete: false, can_export: false })
      setDirty(false)
      setMatrixStatus('idle')
      setStatusText(mode === 'user' ? 'Pilih pegawai terlebih dahulu' : mode === 'division' ? 'Pilih divisi terlebih dahulu' : 'Pilih jabatan terlebih dahulu')
      return
    }

    const controller = new AbortController()
    const params: Record<string, string> = mode === 'global'
      ? { scope: 'global' }
      : mode === 'role'
      ? { scope: 'role', job_position: jobPosition }
      : mode === 'division'
        ? { scope: 'division', unit_kerja: division }
        : { scope: 'user', employee_id: primaryUser }

    setMatrixStatus('loading')
    setMatrixError('')
    setStatusText(mode === 'global' ? 'Memuat permission global...' : mode === 'user' ? 'Memuat akses pegawai...' : mode === 'division' ? 'Memuat matrix divisi...' : 'Memuat matrix jabatan...')

    loadRbacMatrix(basePath, params, controller.signal)
      .then((result) => {
        const next = Object.fromEntries(result.permissions.map((item) => [item.feature_key, normalizeAccess(item.can_view)]))
        const mappingPermission = result.permissions.find((item) => item.feature_key === phMappingFeature)
        const nextActions = {
          can_delete: normalizeAccess(mappingPermission?.can_delete),
          can_export: normalizeAccess(mappingPermission?.can_export),
        }
        setPermissions(next)
        setPersistedPermissions(next)
        setMappingActions(nextActions)
        setPersistedMappingActions(nextActions)
        setGlobalDeniedFeatures(result.global_denied_feature_keys || [])
        setGlobalAllowedFeatures(result.global_allowed_feature_keys || [])
      const nextGlobalActions = result.global_mapping_actions || { can_delete: null, can_export: null }
      setGlobalMappingActions(nextGlobalActions)
      setPersistedGlobalMappingActions(nextGlobalActions)
        setSource(result.source || 'default')
        setDirty(false)
        setMatrixStatus('ready')
        setStatusText(sourceLabel(result.source || 'default'))
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setMatrixError(errorMessage(error))
        setMatrixStatus('error')
        setStatusText(errorMessage(error))
      })

    return () => controller.abort()
  }, [basePath, bootstrapStatus, division, jobPosition, matrixRevision, mode, primaryUser])

  function changeMode(value: string) {
    if (value === 'user' || value === 'role' || value === 'division' || value === 'global') setMode(value)
  }

  function toggleUser(employeeId: string) {
    setSelectedUsers((current) => current.includes(employeeId)
      ? current.filter((id) => id !== employeeId)
      : [...current, employeeId])
  }

  function toggleVisibleUsers() {
    const visibleIds = visibleUsers.map((user) => user.employee_id)
    const visibleIdSet = new Set(visibleIds)
    setSelectedUsers((current) => allVisibleUsersSelected
      ? current.filter((id) => !visibleIdSet.has(id))
      : [...current, ...visibleIds.filter((id) => !current.includes(id))])
  }

  function updateFeature(featureKey: string, checked: boolean) {
    setPermissions((current) => ({ ...current, [featureKey]: checked }))
    setDirty(true)
    setStatusText('Ada perubahan belum disimpan')
  }

  function updateMappingAction(key: 'can_delete' | 'can_export', checked: boolean) {
    setMappingActions((current) => ({ ...current, [key]: checked }))
    setDirty(true)
    setStatusText('Ada perubahan belum disimpan')
  }

  function updateGlobalMappingAction(key: 'can_delete' | 'can_export', checked: boolean | null) {
    setGlobalMappingActions((current) => ({ ...current, [key]: checked }))
    setDirty(true)
    setStatusText('Ada perubahan belum disimpan')
  }

  function updateGroup(groupMenusList: RbacMenu[], checked: boolean) {
    setPermissions((current) => {
      const next = { ...current }
      for (const menu of groupMenusList) next[menu.feature_key] = checked
      return next
    })
    setDirty(true)
    setStatusText('Ada perubahan belum disimpan')
  }

  function discardChanges() {
    setPermissions(persistedPermissions)
    setMappingActions(persistedMappingActions)
    setGlobalMappingActions(persistedGlobalMappingActions)
    setDirty(false)
    setStatusText(sourceLabel(source))
  }

  function buildSavePayload(): SaveRbacPayload | null {
    if (mode === 'global') {
      const changedActions: { can_delete?: boolean | null; can_export?: boolean | null } = {}
      for (const key of ['can_delete', 'can_export'] as const) {
        if (globalMappingActions[key] !== persistedGlobalMappingActions[key]) changedActions[key] = globalMappingActions[key]
      }
      return { scope: 'global', global_action_permissions: { [phMappingFeature]: changedActions } }
    }
    const featureKeys = Object.entries(permissions).filter(([, allowed]) => allowed).map(([key]) => key)
    const action_permissions = { [phMappingFeature]: mappingActions }
    if (mode === 'role' && jobPosition) return { scope: 'role', job_position: jobPosition, feature_keys: featureKeys, action_permissions }
    if (mode === 'division' && division) return { scope: 'division', unit_kerja: division, feature_keys: featureKeys, action_permissions }
    if (mode === 'user' && selectedUsers.length) return { scope: 'user', employee_ids: selectedUsers, feature_keys: featureKeys, action_permissions }
    return null
  }

  async function saveChanges() {
    const payload = buildSavePayload()
    if (!payload || matrixStatus !== 'ready') return

    setBusy('save')
    setStatusText('Menyimpan akses...')
    try {
      await saveRbacMatrix(basePath, payload)
      if (mode === 'global') {
        setPersistedGlobalMappingActions(globalMappingActions)
        toast.success('Akses hapus dan ekspor mapping global tersimpan')
      }
      setDirty(false)
      setMatrixRevision((current) => current + 1)
      setBootstrapRevision((current) => current + 1)
      if (mode !== 'global') toast.success(mode === 'user'
        ? 'Override pegawai tersimpan'
        : mode === 'division'
          ? division === allBranchScopeUnit ? 'Akses seluruh kantor cabang tersimpan' : 'Akses divisi tersimpan'
          : 'Akses jabatan tersimpan')
    } catch (error) {
      setStatusText(errorMessage(error))
      toast.error('Akses gagal disimpan', { description: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function resetUserOverrides() {
    if (mode !== 'user' || selectedUsers.length === 0) return

    setBusy('reset')
    setStatusText('Menghapus override pegawai...')
    try {
      await resetRbacUsers(basePath, selectedUsers)
      setMatrixRevision((current) => current + 1)
      setBootstrapRevision((current) => current + 1)
      toast.success('Override dihapus; akses kembali mengikuti jabatan dan divisi')
    } catch (error) {
      setStatusText(errorMessage(error))
      toast.error('Override gagal dihapus', { description: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function bulkDenyPermission(menu: RbacMenu) {
    setBusy('bulk-delete')
    setStatusText(`Menghapus permission ${menu.feature_label} massal...`)
    try {
      await bulkDenyRbacPermission(basePath, menu.feature_key)
      setBulkDenyTarget(null)
      setMatrixRevision((current) => current + 1)
      setBootstrapRevision((current) => current + 1)
      toast.success(`Permission ${menu.feature_label} direset massal`, { description: 'Akses dapat dinyalakan lagi melalui tab Divisi, Jabatan, atau Pegawai.' })
    } catch (error) {
      setStatusText(errorMessage(error))
      toast.error('Permission gagal dihapus massal', { description: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function bulkGrantPermission(menu: RbacMenu) {
    setBusy('bulk-grant')
    setStatusText(`Menetapkan permission ${menu.feature_label} massal...`)
    try {
      await bulkGrantRbacPermission(basePath, menu.feature_key)
      setBulkGrantTarget(null)
      setMatrixRevision((current) => current + 1)
      setBootstrapRevision((current) => current + 1)
      toast.success(`Permission ${menu.feature_label} ditetapkan massal`, { description: 'Semua pegawai mendapat akses. Akses per divisi, jabatan, atau pegawai tetap bisa disesuaikan.' })
    } catch (error) {
      setStatusText(errorMessage(error))
      toast.error('Permission gagal ditetapkan massal', { description: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  function retry() {
    if (bootstrapStatus === 'error') {
      setBootstrapStatus('loading')
      setBootstrapRevision((current) => current + 1)
      return
    }
    setMatrixRevision((current) => current + 1)
  }

  const isBusy = busy !== null
  const sourceVariant = matrixStatus === 'error' ? 'destructive' : dirty ? 'secondary' : 'outline'

  return (
    <div className="page-stack rbac-admin-page">
      <PageHeader
        className="rbac-page-heading"
        title={collectionNavigationLabels.accessMatrix}
        actions={<Badge variant={sourceVariant} className="rbac-page-status" title={statusText}>
          {matrixStatus === 'loading' || bootstrapStatus === 'loading' ? <LoaderCircle className="animate-spin" /> : dirty ? <AlertCircle /> : <Check />}
          {statusText}
        </Badge>}
      />
      <section className="rbac-workspace">
        <div className="rbac-content">
          {bootstrapStatus === 'loading' && <div className="space-y-3" aria-label="Memuat matrix akses"><Skeleton className="h-9 w-full max-w-md" /><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>}

          {bootstrapStatus === 'error' && <div className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <div className="flex items-center gap-2 font-medium text-destructive"><AlertCircle size={16} /> Matrix akses tidak dapat dimuat</div>
            <p className="text-muted-foreground">{bootstrapError}</p>
            <Button variant="outline" onClick={retry}><RotateCcw size={14} /> Coba lagi</Button>
          </div>}

          {bootstrapStatus === 'ready' && <>
            <div className="rbac-scope-heading">
              <div><strong>Cakupan izin</strong><span>Tentukan izin untuk satu kelompok pengguna</span></div>
              <Tabs className="rbac-scope-tabs-root" value={mode} onValueChange={changeMode}>
              <TabsList variant="line" className="rbac-scope-tabs h-10 w-full justify-start gap-2 rounded-none border-b bg-transparent p-0">
                <TabsTrigger value="role" className="flex-none px-3"><BriefcaseBusiness size={14} /> Per Jabatan</TabsTrigger>
                <TabsTrigger value="division" className="flex-none px-3"><Building2 size={14} /> Per Divisi</TabsTrigger>
                <TabsTrigger value="user" className="flex-none px-3"><UsersRound size={14} /> Per Pegawai</TabsTrigger>
                <TabsTrigger value="global" className="flex-none px-3"><ShieldCheck size={14} /> Global</TabsTrigger>
              </TabsList>
              </Tabs>
            </div>

            {mode !== 'global' && <div className="rbac-scope-fields grid gap-3 sm:grid-cols-2">
              {mode === 'role' && <div className="grid gap-2">
                <Label htmlFor="rbac-job-select">Jabatan</Label>
                <FilterMenuSelect id="rbac-job-select" value={jobPosition} options={jobs.map((job) => ({ value: job, label: job }))} onValueChange={setJobPosition} ariaLabel="Pilih jabatan" placeholder="Pilih jabatan" searchable searchPlaceholder="Cari jabatan..." disabled={!jobs.length} />
              </div>}

              {mode === 'division' && <div className="grid gap-2">
                <Label htmlFor="rbac-division-select">Divisi / kantor</Label>
                <FilterMenuSelect id="rbac-division-select" value={division} options={divisions.map((item) => ({ value: item, label: divisionLabel(item) }))} onValueChange={setDivision} ariaLabel="Pilih divisi atau kantor" placeholder="Pilih divisi atau kantor" searchable searchPlaceholder="Cari divisi atau kantor..." disabled={!divisions.length} />
              </div>}

              {mode === 'user' && <div className="grid gap-2 sm:col-span-2">
                <div className="rbac-user-heading flex flex-wrap items-center justify-between gap-2">
                  <div><Label htmlFor="rbac-user-search">Pilih pegawai</Label><span>{selectedUsers.length ? `${selectedUsers.length} dipilih` : `${users.length.toLocaleString('id-ID')} pegawai tersedia`}</span></div>
                  {selectedUsers.length > 0 && <Badge variant="secondary">{selectedUsers.length} dipilih</Badge>}
                </div>
                <div className="rbac-user-tools flex flex-col gap-2 sm:flex-row">
                  <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input id="rbac-user-search" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Cari nama, ID, jabatan, atau kantor..." className="pl-8" /></div>
                  <Button type="button" variant="outline" onClick={toggleVisibleUsers} disabled={!visibleUsers.length}>{allVisibleUsersSelected ? 'Lepas hasil' : 'Pilih hasil'}</Button>
                </div>
                <div className="rbac-user-list grid max-h-56 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
                  {visibleUsers.map((user) => <label key={user.employee_id} className={`rbac-user-option flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-2 hover:bg-muted/60${selectedUserSet.has(user.employee_id) ? ' is-selected' : ''}`}>
                    <Checkbox checked={selectedUserSet.has(user.employee_id)} onCheckedChange={() => toggleUser(user.employee_id)} aria-label={`Pilih ${user.full_name || user.employee_id}`} />
                    <span className="grid min-w-0"><strong className="truncate text-xs font-medium">{user.full_name || user.employee_id}</strong><small className="truncate text-[11px] text-muted-foreground">{[user.employee_id, user.job_position || 'Jabatan belum diisi', user.unit_kerja].filter(Boolean).join(' · ')}</small></span>
                  </label>)}
                  {!visibleUsers.length && <p className="col-span-full px-2 py-6 text-center text-sm text-muted-foreground">Pegawai tidak ditemukan.</p>}
                </div>
              </div>}
            </div>}

            {mode === 'user' && selectedUsers.length > 1 && <div className="rbac-selection-warning rounded-md border-l-2 border-primary/50 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Matrix pegawai pertama menjadi acuan saat menyimpan ke semua pegawai terpilih.</div>}
            <div className="rbac-scope-note"><Info size={15} aria-hidden="true" /><span>{mode === 'global' ? 'Tetapkan atau reset permission untuk semua pegawai. Akses khusus per divisi, jabatan, atau pegawai tetap bisa disesuaikan. Hak hapus dan ekspor mapping juga dapat diatur di sini.' : scopeNotes[mode]}</span></div>

            <div className="rbac-matrix overflow-hidden rounded-lg border border-border/70 bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2 text-xs text-muted-foreground">
                <span>{matrixStatus === 'ready' ? mode === 'global' ? `${globalAllowedFeatures.length} ditetapkan · ${globalDeniedFeatures.length} direset` : `${enabledCount}/${menus.length} menu aktif` : matrixStatus === 'loading' ? 'Memuat akses...' : 'Akses menu'}</span>
                <Badge variant="outline">{matrixStatus === 'ready' ? sourceLabel(source) : matrixStatus === 'error' ? 'Gagal dimuat' : ' '}</Badge>
              </div>
              <div className="max-h-[min(58vh,540px)] overflow-auto" aria-busy={matrixStatus === 'loading'}>
                <Table className="min-w-[900px] border-collapse">
                  <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur [&_tr]:border-border/70">
                    <TableRow className="hover:bg-transparent">
                      {mode === 'global' ? <>
                        <TableHead className="w-[34%] text-xs text-muted-foreground">Fitur / permission</TableHead>
                        <TableHead className="w-[18%] text-xs text-muted-foreground">Jenis</TableHead>
                        <TableHead className="w-[15%] text-center text-xs text-muted-foreground">Status global</TableHead>
                        <TableHead className="w-[22%] text-center text-xs text-muted-foreground">Aksi</TableHead>
                        <TableHead className="w-[11%] text-center text-xs text-muted-foreground">Pegawai dapat akses</TableHead>
                        <TableHead className="w-[10%] text-center text-xs text-muted-foreground">Hapus mapping</TableHead>
                        <TableHead className="w-[10%] text-center text-xs text-muted-foreground">Ekspor mapping</TableHead>
                      </> : <>
                        <TableHead className="w-[42%] text-xs text-muted-foreground">Fitur / tindakan</TableHead>
                        <TableHead className="w-[20%] text-xs text-muted-foreground">Jenis</TableHead>
                        <TableHead className="w-[12%] text-center text-xs text-muted-foreground">Akses</TableHead>
                        <TableHead className="w-[10%] text-center text-xs text-muted-foreground">Hapus mapping</TableHead>
                        <TableHead className="w-[10%] text-center text-xs text-muted-foreground">Ekspor mapping</TableHead>
                      </>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {matrixStatus === 'loading' && <TableRow><TableCell colSpan={mode === 'global' ? 7 : 5} className="h-28 text-center text-muted-foreground"><LoaderCircle size={16} className="mr-2 inline animate-spin" /> Memuat matrix akses...</TableCell></TableRow>}
                    {matrixStatus === 'error' && <TableRow><TableCell colSpan={mode === 'global' ? 7 : 5} className="h-28 text-center"><div className="grid justify-items-center gap-2 text-sm text-muted-foreground"><span>{matrixError}</span><Button size="sm" variant="outline" onClick={retry}><RotateCcw size={13} /> Coba lagi</Button></div></TableCell></TableRow>}
                    {matrixStatus === 'idle' && <TableRow><TableCell colSpan={mode === 'global' ? 7 : 5} className="h-28 text-center text-sm text-muted-foreground"><div className="rbac-empty-state"><div><ShieldCheck size={17} /></div><strong>{mode === 'user' && selectedUsers.length === 0 ? 'Pilih pegawai untuk melihat akses' : statusText}</strong><span>{mode === 'user' && selectedUsers.length === 0 ? 'Gunakan pencarian di atas, lalu pilih satu atau beberapa pegawai.' : 'Pilih cakupan yang ingin diatur.'}</span></div></TableCell></TableRow>}
                    {matrixStatus === 'ready' && groupedMenus.map(([group, groupItems]) => {
                      const availableGroupItems = groupItems
                      const enabledInGroup = availableGroupItems.filter((menu) => permissions[menu.feature_key]).length
                      const groupChecked: boolean | 'indeterminate' = enabledInGroup === availableGroupItems.length && availableGroupItems.length > 0 ? true : enabledInGroup > 0 ? 'indeterminate' : false
                      return <Fragment key={group}>
                        <TableRow key={`group-${group}`} className="border-border/60 bg-muted/45 hover:bg-muted/45">
                          {mode === 'global' ? <>
                            <TableCell><div className="grid"><strong className="text-xs">{group}</strong><small className="text-[10px] text-muted-foreground">{groupItems.length} permission</small></div></TableCell>
                            <TableCell /><TableCell /><TableCell /><TableCell /><TableCell /><TableCell />
                          </> : <>
                            <TableCell><div className="flex items-center gap-2"><Checkbox checked={groupChecked} disabled={!availableGroupItems.length} onCheckedChange={(checked) => updateGroup(groupItems, checked === true)} aria-label={`Pilih semua fitur ${group}`} /><span className="grid"><strong className="text-xs">{group}</strong><small className="text-[10px] text-muted-foreground">{groupItems.length} fitur</small></span></div></TableCell>
                            <TableCell />
                            <TableCell className="text-center text-xs font-semibold text-muted-foreground">{enabledInGroup}/{groupItems.length}</TableCell>
                            <TableCell />
                            <TableCell />
                          </>}
                        </TableRow>
                        {groupItems.map((menu) => <TableRow key={menu.feature_key} className="rbac-menu-row border-border/50 hover:bg-muted/35">
                          <TableCell className="font-medium"><span className="rbac-menu-child">{menu.feature_label}</span></TableCell>
                          <TableCell className="text-muted-foreground">{menu.feature_key.includes(':action:') ? 'Tindakan' : 'Halaman'}</TableCell>
                          {mode === 'global' ? <>
                            <TableCell className="text-center">{globalAllowedFeatures.includes(menu.feature_key) ? <Badge variant="default">Ditetapkan massal</Badge> : globalDeniedFeatures.includes(menu.feature_key) ? <Badge variant="secondary">Default direset</Badge> : <Badge variant="outline">Default awal</Badge>}</TableCell>
                            <TableCell className="text-center"><div className="flex flex-wrap justify-center gap-1"><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px] text-destructive hover:bg-destructive/5 hover:text-destructive" disabled={isBusy || matrixStatus !== 'ready'} onClick={() => setBulkDenyTarget(menu)} title={`Cabut permission ${menu.feature_label} secara massal.`}><Trash2 size={12} /> Hapus massal</Button><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" disabled={isBusy || matrixStatus !== 'ready'} onClick={() => setBulkGrantTarget(menu)} title={`Tetapkan permission ${menu.feature_label} secara massal.`}><Check size={12} /> Tetapkan massal</Button></div></TableCell>
                            <TableCell className="text-center"><Badge variant="outline" title={bootstrap?.permission_counts ? `${bootstrap.permission_counts[menu.feature_key] ?? 0} dari ${users.length} pegawai aktif` : 'Hitungan belum dikirim oleh API server'}>{bootstrap?.permission_counts ? `${bootstrap.permission_counts[menu.feature_key] ?? 0} pegawai` : 'Belum tersedia'}</Badge></TableCell>
                            <TableCell className="text-center">{menu.feature_key === phMappingFeature && <div className="grid justify-items-center gap-1"><div className="flex flex-wrap justify-center gap-1"><Button type="button" size="sm" variant={globalMappingActions.can_delete === false ? 'destructive' : 'outline'} className="h-7 px-2 text-[10px]" disabled={isBusy} onClick={() => updateGlobalMappingAction('can_delete', false)} title="Cabut hak hapus mapping untuk semua pegawai">Hapus massal</Button><Button type="button" size="sm" variant={globalMappingActions.can_delete === true ? 'default' : 'outline'} className="h-7 px-2 text-[10px]" disabled={isBusy} onClick={() => updateGlobalMappingAction('can_delete', true)} title="Tetapkan hak hapus mapping untuk semua pegawai">Tetapkan massal</Button></div><small className="text-[10px] text-muted-foreground">{globalMappingActions.can_delete === null ? 'Default awal' : globalMappingActions.can_delete ? 'Ditetapkan' : 'Direset'}</small>{globalMappingActions.can_delete !== null && <Button type="button" size="icon-sm" variant="ghost" className="h-6 w-6" aria-label="Kembalikan hak hapus mapping ke default" title="Kembalikan ke default" onClick={() => updateGlobalMappingAction('can_delete', null)}><RotateCcw size={11} /></Button>}</div>}</TableCell>
                            <TableCell className="text-center">{menu.feature_key === phMappingFeature && <div className="grid justify-items-center gap-1"><div className="flex flex-wrap justify-center gap-1"><Button type="button" size="sm" variant={globalMappingActions.can_export === false ? 'destructive' : 'outline'} className="h-7 px-2 text-[10px]" disabled={isBusy} onClick={() => updateGlobalMappingAction('can_export', false)} title="Cabut hak ekspor mapping untuk semua pegawai">Hapus massal</Button><Button type="button" size="sm" variant={globalMappingActions.can_export === true ? 'default' : 'outline'} className="h-7 px-2 text-[10px]" disabled={isBusy} onClick={() => updateGlobalMappingAction('can_export', true)} title="Tetapkan hak ekspor mapping untuk semua pegawai">Tetapkan massal</Button></div><small className="text-[10px] text-muted-foreground">{globalMappingActions.can_export === null ? 'Default awal' : globalMappingActions.can_export ? 'Ditetapkan' : 'Direset'}</small>{globalMappingActions.can_export !== null && <Button type="button" size="icon-sm" variant="ghost" className="h-6 w-6" aria-label="Kembalikan hak ekspor mapping ke default" title="Kembalikan ke default" onClick={() => updateGlobalMappingAction('can_export', null)}><RotateCcw size={11} /></Button>}</div>}</TableCell>
                          </> : <>
                            <TableCell className="text-center"><Checkbox checked={Boolean(permissions[menu.feature_key])} onCheckedChange={(checked) => updateFeature(menu.feature_key, checked === true)} aria-label={`Akses ${menu.feature_label}`} /></TableCell>
                            <TableCell className="text-center">{menu.feature_key === phMappingFeature && <Checkbox checked={mappingActions.can_delete} onCheckedChange={(checked) => updateMappingAction('can_delete', checked === true)} aria-label="Hak hapus mapping PH" />}</TableCell>
                            <TableCell className="text-center">{menu.feature_key === phMappingFeature && <Checkbox checked={mappingActions.can_export} onCheckedChange={(checked) => updateMappingAction('can_export', checked === true)} aria-label="Hak ekspor mapping PH" />}</TableCell>
                          </>}
                        </TableRow>)}
                      </Fragment>
                    })}
                    {matrixStatus === 'ready' && !menus.length && <TableRow><TableCell colSpan={mode === 'global' ? 7 : 5} className="h-28 text-center text-sm text-muted-foreground">Belum ada menu yang dapat diatur.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </div>
            </div>

            <Dialog open={bulkDenyTarget !== null} onOpenChange={(open) => !isBusy && !open && setBulkDenyTarget(null)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Reset permission {bulkDenyTarget?.feature_label} untuk semua scope?</DialogTitle>
                  <DialogDescription>Permission <strong>{bulkDenyTarget?.feature_label}</strong> yang tersimpan di Pegawai, Jabatan, dan Divisi akan dinonaktifkan. Setelah reset ini, kamu bisa mengatur pemberian akses lagi dari masing-masing tab.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild><Button type="button" variant="outline" disabled={isBusy}>Batal</Button></DialogClose>
                  <Button type="button" variant="destructive" disabled={isBusy || !bulkDenyTarget} onClick={() => bulkDenyTarget && void bulkDenyPermission(bulkDenyTarget)}>
                    {busy === 'bulk-delete' ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />} Hapus massal
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={bulkGrantTarget !== null} onOpenChange={(open) => !isBusy && !open && setBulkGrantTarget(null)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Tetapkan permission {bulkGrantTarget?.feature_label} untuk semua pegawai?</DialogTitle>
                  <DialogDescription>Akses <strong>{bulkGrantTarget?.feature_label}</strong> akan diberikan ke semua pegawai, termasuk jabatan, divisi, dan pegawai yang belum punya pengaturan tersimpan. Setelahnya, akses khusus tetap bisa diubah dari tab masing-masing.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild><Button type="button" variant="outline" disabled={isBusy}>Batal</Button></DialogClose>
                  <Button type="button" disabled={isBusy || !bulkGrantTarget} onClick={() => bulkGrantTarget && void bulkGrantPermission(bulkGrantTarget)}>
                    {busy === 'bulk-grant' ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} Tetapkan massal
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <div className="rbac-save-bar flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-muted-foreground">{menus.length} fitur · {matrixStatus === 'ready' ? sourceLabel(source) : statusText}</span>
              <div className="flex flex-wrap justify-end gap-2">
                {mode === 'user' && <Button type="button" variant="destructive" disabled={!selectedUsers.length || isBusy} onClick={() => void resetUserOverrides()}><RotateCcw size={14} /> Reset override</Button>}
                {dirty && <Button type="button" variant="outline" disabled={isBusy} onClick={discardChanges}>Batalkan</Button>}
                <Button type="button" disabled={!dirty || matrixStatus !== 'ready' || isBusy} onClick={() => void saveChanges()}>
                  {busy === 'save' ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}
                  {mode === 'global' ? 'Simpan aksi global' : mode === 'user' ? 'Simpan override' : 'Simpan akses'}
                </Button>
              </div>
            </div>
          </>}
        </div>
      </section>
    </div>
  )
}
