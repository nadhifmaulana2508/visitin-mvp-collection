import { useEffect, useState } from 'react'
import { LoaderCircle, Save, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/page-header'
import { PillBadge } from '@/components/ui/badge'
import { appContext } from '@/lib/app-context'
import { loadCreditRealizationMode, saveCreditRealizationMode, type CreditRealizationMode, type CreditRealizationModeSettings } from '@/lib/credit-workflow-api'

const modes: Array<{ value: CreditRealizationMode; label: string; description: string }> = [
  { value: 'NONAKTIF', label: 'Nonaktif', description: 'Pengecekan rekening dan closing otomatis dihentikan.' },
  { value: 'UJI_COBA', label: 'Uji coba', description: 'Gunakan skenario simulasi. Tidak ada data prospek yang diubah.' },
  { value: 'AKTIF', label: 'Aktif', description: 'Pakai Bank API production dan izinkan closing otomatis saat cocok.' },
]

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Permintaan gagal. Coba lagi.'
}

export function CreditRealizationSettingsPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [settings, setSettings] = useState<CreditRealizationModeSettings | null>(null)
  const [mode, setMode] = useState<CreditRealizationMode>('UJI_COBA')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const result = await loadCreditRealizationMode(basePath)
      setSettings(result)
      setMode(result.mode)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void reload() }, [basePath])

  async function save() {
    setSaving(true)
    try {
      const result = await saveCreditRealizationMode(basePath, mode)
      toast.success(`Mode diubah ke ${modes.find((item) => item.value === result.mode)?.label || result.mode}`)
      await reload()
    } catch (cause) {
      toast.error('Mode gagal diubah', { description: errorText(cause) })
    } finally {
      setSaving(false)
    }
  }

  return <div className="page-stack credit-realization-settings-page">
    <PageHeader title="Integrasi API" description="Atur pengecekan realisasi kredit pada pipeline." />
    {loading ? <section className="credit-realization-settings-card" role="status"><LoaderCircle size={17} className="animate-spin" /> Memuat pengaturan…</section> : error ? <section className="credit-realization-settings-card" role="alert"><p>{error}</p><Button variant="outline" onClick={() => void reload()}>Coba lagi</Button></section> : settings && <>
      <section className="credit-realization-settings-card">
        <div className="credit-realization-settings-heading"><div><h2>Realisasi kredit</h2><p>Mode awal untuk deploy adalah Uji coba.</p></div><PillBadge tone={settings.mode === 'AKTIF' ? 'success' : settings.mode === 'UJI_COBA' ? 'warning' : 'neutral'}>{modes.find((item) => item.value === settings.mode)?.label}</PillBadge></div>
        <div className={`credit-realization-api-status${settings.api_configured ? ' is-ready' : ''}`}><ShieldCheck size={17} /><span>{settings.api_configured ? 'Konfigurasi API server tersedia' : 'Konfigurasi API server belum lengkap'}</span>{settings.forced_off && <strong>Dimatikan dari environment</strong>}</div>
        <div className="credit-realization-mode-options" role="radiogroup" aria-label="Mode integrasi realisasi kredit">
          {modes.map((item) => <label key={item.value} className={mode === item.value ? 'is-selected' : ''}><input type="radio" name="credit-realization-mode" value={item.value} checked={mode === item.value} disabled={settings.forced_off} onChange={() => setMode(item.value)} /><span><strong>{item.label}</strong><small>{item.description}</small></span></label>)}
        </div>
        <div className="credit-realization-settings-footer"><span>{settings.updated_at ? `Diubah ${new Date(settings.updated_at.replace(' ', 'T')).toLocaleString('id-ID')} oleh ${settings.updated_by || 'admin'}` : 'Belum pernah diubah'}</span><Button onClick={() => void save()} disabled={saving || settings.forced_off || mode === settings.mode}>{saving ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}Simpan mode</Button></div>
      </section>
      <section className="credit-realization-settings-card"><div className="credit-realization-settings-heading"><div><h2>Riwayat perubahan</h2><p>Perubahan mode terakhir.</p></div></div>{settings.history.length ? <div className="credit-realization-mode-history">{settings.history.map((item, index) => <div key={`${item.changed_at}-${index}`}><PillBadge tone={item.mode === 'AKTIF' ? 'success' : item.mode === 'UJI_COBA' ? 'warning' : 'neutral'}>{modes.find((option) => option.value === item.mode)?.label || item.mode}</PillBadge><span>{item.changed_by}</span><time>{new Date(item.changed_at.replace(' ', 'T')).toLocaleString('id-ID')}</time></div>)}</div> : <p className="credit-realization-settings-empty">Belum ada perubahan mode.</p>}</section>
    </>}
  </div>
}
