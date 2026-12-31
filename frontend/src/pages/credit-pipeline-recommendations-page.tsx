import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { AlertCircle, Landmark, LoaderCircle, RefreshCw, Target, TrendingUp, Wallet } from 'lucide-react'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { VisitinTable } from '@/components/data-table'
import { VisitinKpis } from '@/components/visitin-kpis'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { appContext } from '@/lib/app-context'
import { loadCreditPipelineRecommendations, type CreditPipelineRecommendationItem, type CreditPipelineRecommendationResponse } from '@/lib/credit-workflow-api'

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

function MetricCell({ count, amount, percent }: { count: number; amount: string | number | null | undefined; percent?: string | number | null }) {
  return <span className="credit-recommendations-metric-cell"><strong>{count}</strong><small>{formatNominal(amount)}{percent !== undefined ? ` · ${formatPercent(percent)}` : ''}</small></span>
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
  const columns = useMemo<ColumnDef<CreditPipelineRecommendationItem, any>[]>(() => [
    { accessorKey: 'group_label', id: 'group', header: groupLabel, cell: ({ row }) => <strong>{row.original.group_label || row.original.nama_kantor || row.original.group_code || '—'}</strong>, meta: { mobileRole: 'title' } },
    { accessorKey: 'noa_target', header: 'Target NOA', cell: ({ row }) => row.original.noa_target },
    { accessorKey: 'plafon_closing', header: 'Plafon closing', cell: ({ row }) => formatNominal(row.original.plafon_closing) },
    { accessorKey: 'nominal_sudah', header: 'Terealisasi', cell: ({ row }) => <MetricCell count={row.original.noa_sudah} amount={row.original.nominal_sudah} percent={row.original.persentase_sudah} /> },
    { accessorKey: 'sisa_belum_lunas', header: 'Belum lunas', cell: ({ row }) => <MetricCell count={row.original.noa_belum_lunas} amount={row.original.sisa_belum_lunas} /> },
    { accessorKey: 'nominal_lunas', header: 'Lunas', cell: ({ row }) => <MetricCell count={row.original.noa_lunas} amount={row.original.nominal_lunas} /> },
    { accessorKey: 'os_topup', header: 'Top up', cell: ({ row }) => <MetricCell count={row.original.noa_topup} amount={row.original.os_topup} /> },
    { accessorKey: 'os_retensi', header: 'Retensi', cell: ({ row }) => <MetricCell count={row.original.noa_retensi} amount={row.original.os_retensi} /> },
    { accessorKey: 'os_drop', header: 'Drop', cell: ({ row }) => <MetricCell count={row.original.noa_drop} amount={row.original.os_drop} /> },
  ], [groupLabel])

  const kpis = [
    { id: 'target', label: 'Target', value: loading ? '—' : `${summary?.noa_target ?? 0} NOA`, description: loading ? 'Memuat…' : formatNominal(summary?.plafon_closing), icon: <Target size={16} /> },
    { id: 'actual', label: 'Terealisasi', value: loading ? '—' : `${summary?.noa_sudah ?? 0} NOA`, description: loading ? 'Memuat…' : `${formatNominal(summary?.nominal_sudah)} · ${formatPercent(summary?.persentase_sudah)}`, icon: <TrendingUp size={16} /> },
    { id: 'unpaid', label: 'Belum lunas', value: loading ? '—' : `${summary?.noa_belum_lunas ?? 0} NOA`, description: loading ? 'Memuat…' : formatNominal(summary?.sisa_belum_lunas), icon: <Wallet size={16} /> },
    { id: 'topup', label: 'Top up', value: loading ? '—' : `${summary?.noa_topup ?? 0} NOA`, description: loading ? 'Memuat…' : formatNominal(summary?.os_topup), icon: <Landmark size={16} /> },
  ]

  const breakdownOptions = [
    { value: 'CABANG', label: 'Cabang' },
    { value: 'KANKAS', label: 'Kankas' },
    { value: 'AO', label: 'AO' },
  ]
  const collectibilityOptions = [
    { value: 'L,DP', label: 'Lancar dan DPK' },
    { value: 'L', label: 'Lancar' },
    { value: 'DP', label: 'DPK' },
  ]

  return <div className="page-stack credit-recommendations-page">
    <PageHeader title="Rekomendasi pipeline" description="Rekap target dan realisasi kredit berdasarkan data Bank API." actions={<Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}Muat ulang</Button>} />

    <Card className="credit-recommendations-filter-card">
      <CardContent>
        <form className="credit-recommendations-filters" onSubmit={submit}>
          <div className="credit-recommendations-filter-field"><Label htmlFor="recommendations-target-year">Tahun target</Label><Input id="recommendations-target-year" type="number" min="2000" max="2100" value={targetYear} onChange={(event) => setTargetYear(Number(event.target.value))} /></div>
          <div className="credit-recommendations-filter-field"><Label htmlFor="recommendations-actual-date">Tanggal data</Label><Input id="recommendations-actual-date" type="date" value={actualDate} onChange={(event) => setActualDate(event.target.value)} /></div>
          <div className="credit-recommendations-filter-field"><Label htmlFor="recommendations-breakdown">Rincian berdasarkan</Label><FilterMenuSelect id="recommendations-breakdown" ariaLabel="Rincian berdasarkan" value={breakdownBy} onValueChange={(value) => setBreakdownBy(value as typeof breakdownBy)} options={breakdownOptions} /></div>
          <div className="credit-recommendations-filter-field"><Label htmlFor="recommendations-collectibility">Kolektibilitas</Label><FilterMenuSelect id="recommendations-collectibility" ariaLabel="Kolektibilitas" value={collectibility} onValueChange={setCollectibility} options={collectibilityOptions} /></div>
          <div className="credit-recommendations-filter-field"><Label htmlFor="recommendations-office-code">Kode kantor <span>Opsional, sesuai akses akun</span></Label><Input id="recommendations-office-code" inputMode="numeric" maxLength={3} placeholder="Semua dalam akses" value={officeCode} onChange={(event) => setOfficeCode(event.target.value.replace(/\D/g, '').slice(0, 3))} /></div>
          <Button type="submit" disabled={loading}><Target size={15} />Terapkan</Button>
        </form>
      </CardContent>
    </Card>

    {error ? <section className="credit-recommendations-error" role="alert"><AlertCircle size={18} /><div><strong>Rekomendasi belum tersedia</strong><p>{error}</p></div><Button type="button" variant="outline" onClick={() => void load()}>Coba lagi</Button></section> : <>
      <VisitinKpis items={kpis} ariaLabel="Ringkasan rekomendasi pipeline" columns={4} />

      <section className="credit-recommendations-results">
        <div className="credit-recommendations-table-heading"><div><h2>Rincian {groupLabel.toLocaleLowerCase('id')}</h2><p>{result?.period ? `Periode target ${result.period.tahun_jt} · data sampai ${result.period.actual_date}` : 'Menunggu data Bank API'}</p></div><span>{loading ? 'Memuat…' : `${result?.total ?? 0} baris`}</span></div>
        <VisitinTable
          className="credit-recommendations-data-table"
          ariaLabel={`Rincian rekomendasi pipeline berdasarkan ${groupLabel.toLocaleLowerCase('id')}`}
          columns={columns}
          data={loading ? [] : result?.items ?? []}
          emptyMessage={loading ? 'Memuat data…' : 'Tidak ada rincian untuk filter ini.'}
          emptyContent={<div className="credit-recommendations-empty">{loading ? 'Memuat data…' : 'Tidak ada rincian untuk filter ini.'}</div>}
          enableSorting
          clientPagination={{ initialPageSize: 10, pageSizeOptions: [10, 25, 50], resultLabel: 'baris' }}
        />
        {result?.scope && <footer className="credit-recommendations-scope">Ruang lingkup: {result.scope.type}{result.scope.region_name ? ` · ${result.scope.region_name}` : ''} · {result.scope.office_codes.length} kantor</footer>}
      </section>
    </>}
  </div>
}
