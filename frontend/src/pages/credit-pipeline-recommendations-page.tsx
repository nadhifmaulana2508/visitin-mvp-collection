import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Landmark, LoaderCircle, RefreshCw, Target, TrendingUp, Wallet } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { appContext } from '@/lib/app-context'
import { loadCreditPipelineRecommendations, type CreditPipelineRecommendationResponse } from '@/lib/credit-workflow-api'

function defaultTargetYear() {
  return new Date().getFullYear()
}

function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function formatNominal(value: string | number | null | undefined) {
  const raw = String(value ?? '0').trim()
  const [integer = '0', decimal] = raw.split('.')
  const sign = integer.startsWith('-') ? '-' : ''
  const digits = integer.replace(/[^0-9]/g, '') || '0'
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const cents = decimal && decimal !== '00' ? `,${decimal.replace(/0+$/, '')}` : ''
  return `Rp ${sign}${grouped}${cents}`
}

function formatPercent(value: string | number | null | undefined) {
  const raw = String(value ?? '0').replace('.', ',')
  return `${raw}%`
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Data rekomendasi gagal dimuat.'
}

export function CreditPipelineRecommendationsPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [targetYear, setTargetYear] = useState(defaultTargetYear)
  const [actualDate, setActualDate] = useState(todayString)
  const [breakdownBy, setBreakdownBy] = useState<'CABANG' | 'KANKAS' | 'AO'>('CABANG')
  const [collectibility, setCollectibility] = useState('L,DP')
  const [officeCode, setOfficeCode] = useState('')
  const [result, setResult] = useState<CreditPipelineRecommendationResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const closingYear = Number(targetYear) - 1
      const response = await loadCreditPipelineRecommendations(basePath, {
        closing_date: `${closingYear}-12-31`,
        actual_date: actualDate,
        breakdown_by: breakdownBy,
        kolektibilitas: collectibility,
        ...(officeCode.trim() ? { kode_kantor: officeCode.trim() } : {}),
      })
      setResult(response)
    } catch (cause) {
      setResult(null)
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }, [actualDate, basePath, breakdownBy, collectibility, officeCode, targetYear])

  useEffect(() => { void load() }, [basePath])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void load()
  }

  const summary = result?.summary
  const groupLabel = breakdownBy === 'CABANG' ? 'Cabang' : breakdownBy === 'KANKAS' ? 'Kankas' : 'AO'

  return <div className="page-stack credit-recommendations-page">
    <PageHeader title="Rekomendasi pipeline" description="Rekap target dan realisasi kredit berdasarkan data Bank API." actions={<Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}Muat ulang</Button>} />
    <form className="credit-recommendations-filters" onSubmit={submit}>
      <label>Tahun target<input type="number" min="2000" max="2100" value={targetYear} onChange={(event) => setTargetYear(Number(event.target.value))} /></label>
      <label>Tanggal data<input type="date" value={actualDate} onChange={(event) => setActualDate(event.target.value)} /></label>
      <label>Rincian berdasarkan<select value={breakdownBy} onChange={(event) => setBreakdownBy(event.target.value as typeof breakdownBy)}><option value="CABANG">Cabang</option><option value="KANKAS">Kankas</option><option value="AO">AO</option></select></label>
      <label>Kolektibilitas<select value={collectibility} onChange={(event) => setCollectibility(event.target.value)}><option value="L,DP">Lancar dan DPK</option><option value="L">Lancar</option><option value="DP">DPK</option></select></label>
      <label>Kode kantor <small>Opsional, sesuai akses akun</small><input inputMode="numeric" maxLength={3} placeholder="Semua dalam akses" value={officeCode} onChange={(event) => setOfficeCode(event.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
      <Button type="submit" disabled={loading}><Target size={15} />Terapkan</Button>
    </form>

    {error ? <section className="credit-recommendations-error" role="alert"><AlertCircle size={18} /><div><strong>Rekomendasi belum tersedia</strong><p>{error}</p></div><Button type="button" variant="outline" onClick={() => void load()}>Coba lagi</Button></section> : <>
      <div className="credit-recommendations-summary">
        <article><span><Target size={16} />Target</span><strong>{loading ? '—' : summary?.noa_target ?? 0} NOA</strong><small>{loading ? 'Memuat…' : formatNominal(summary?.plafon_closing)}</small></article>
        <article><span><TrendingUp size={16} />Terealisasi</span><strong>{loading ? '—' : summary?.noa_sudah ?? 0} NOA</strong><small>{loading ? 'Memuat…' : `${formatNominal(summary?.nominal_sudah)} · ${formatPercent(summary?.persentase_sudah)}`}</small></article>
        <article><span><Wallet size={16} />Belum lunas</span><strong>{loading ? '—' : summary?.noa_belum_lunas ?? 0} NOA</strong><small>{loading ? 'Memuat…' : formatNominal(summary?.sisa_belum_lunas)}</small></article>
        <article><span><Landmark size={16} />Top up</span><strong>{loading ? '—' : summary?.noa_topup ?? 0} NOA</strong><small>{loading ? 'Memuat…' : formatNominal(summary?.os_topup)}</small></article>
      </div>

      <section className="credit-recommendations-table-wrap">
        <div className="credit-recommendations-table-heading"><div><h2>Rincian {groupLabel.toLocaleLowerCase('id')}</h2><p>{result?.period ? `Periode target ${result.period.tahun_jt} · data sampai ${result.period.actual_date}` : 'Menunggu data Bank API'}</p></div><span>{loading ? 'Memuat…' : `${result?.total ?? 0} baris`}</span></div>
        <div className="credit-recommendations-table-scroll"><table><thead><tr><th>{groupLabel}</th><th>Target NOA</th><th>Plafon closing</th><th>Terealisasi</th><th>Belum lunas</th><th>Lunas</th><th>Top up</th><th>Retensi</th><th>Drop</th></tr></thead><tbody>
          {loading ? <tr><td colSpan={9} className="credit-recommendations-empty">Memuat data…</td></tr> : result?.items.length ? result.items.map((item, index) => <tr key={`${item.group_code || item.kode_cabang || index}-${index}`}><td><strong>{item.group_label || item.nama_kantor || item.group_code || '—'}</strong></td><td>{item.noa_target}</td><td>{formatNominal(item.plafon_closing)}</td><td><strong>{item.noa_sudah}</strong><small>{formatNominal(item.nominal_sudah)} · {formatPercent(item.persentase_sudah)}</small></td><td><strong>{item.noa_belum_lunas}</strong><small>{formatNominal(item.sisa_belum_lunas)}</small></td><td><strong>{item.noa_lunas}</strong><small>{formatNominal(item.nominal_lunas)}</small></td><td>{item.noa_topup}<small>{formatNominal(item.os_topup)}</small></td><td>{item.noa_retensi}<small>{formatNominal(item.os_retensi)}</small></td><td>{item.noa_drop}<small>{formatNominal(item.os_drop)}</small></td></tr>) : <tr><td colSpan={9} className="credit-recommendations-empty">Tidak ada rincian untuk filter ini.</td></tr>}
        </tbody></table></div>
        {result?.scope && <footer>Ruang lingkup: {result.scope.type}{result.scope.region_name ? ` · ${result.scope.region_name}` : ''} · {result.scope.office_codes.length} kantor</footer>}
      </section>
    </>}
  </div>
}
