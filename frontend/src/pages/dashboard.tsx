import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, Check, CircleDot, Clock3, ShieldAlert, WalletCards } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { appContext, demoIdentity } from '@/lib/app-context'
import { demoDebtors, formatCurrency, formatDateTime, lineInfo, lineOrder, type CollectionLine } from '@/lib/demo-data'
import { useCollectionStore } from '@/lib/collection-store'

export function DashboardPage() {
  const { activities } = useCollectionStore()
  const job = `${demoIdentity.jobPosition} ${demoIdentity.group}`.toLocaleLowerCase('id-ID')
  const isLeader = /pimpinan|kepala|korwil|direktur|pusat|pemimpin/.test(job)
  const isCreditOfficer = /kredit/.test(job) && !/remedial/.test(job)
  const accessibleLines = lineOrder.filter((line) => appContext?.menuAccess?.collection?.[line] !== false)
  const preferredLines: CollectionLine[] = isCreditOfficer ? ['sc'] : isLeader ? lineOrder : ['be', 'fe']
  const relevantLines = preferredLines.filter((line) => accessibleLines.includes(line))
  const dashboardLine = relevantLines[0] || accessibleLines[0] || 'hapus-buku'
  const greetingName = demoIdentity.isPreview ? (isLeader ? 'Pimpinan' : isCreditOfficer ? 'AO Kredit' : 'AO Remedial') : demoIdentity.name.split(' ')[0]
  const title = isLeader ? 'Pantau portofolio penagihan' : 'Agenda tindak lanjut'
  const description = isLeader
    ? 'Ringkasan lintas lini untuk membantu melihat fokus kerja tim.'
    : 'Daftar contoh prioritas yang dapat dibuka untuk melihat detail dan mencatat aktivitas.'
  const seenAccounts = new Set<string>()
  const priorityDebtors = demoDebtors
    .filter((debtor) => relevantLines.includes(debtor.line) && debtor.status !== 'Selesai')
    .sort((a, b) => b.daysPastDue - a.daysPastDue)
    .filter((debtor) => {
      if (seenAccounts.has(debtor.account)) return false
      seenAccounts.add(debtor.account)
      return true
    })
    .slice(0, 4)
  const uniqueAccounts = [...new Map(demoDebtors.map((debtor) => [debtor.account, debtor])).values()]
  const openCount = uniqueAccounts.filter((debtor) => debtor.status !== 'Selesai').length
  const totalBalance = uniqueAccounts.reduce((total, debtor) => total + debtor.balance, 0)
  const completedCount = uniqueAccounts.filter((debtor) => debtor.status === 'Selesai').length

  return (
    <div className="page-stack">
      <section className="page-intro dashboard-intro">
        <div>
          <div className="overline"><span className="overline-mark" /> Penagihan</div>
          <h1>Selamat datang, {greetingName}</h1>
          <p>{description}</p>
        </div>
        <Button asChild className="primary-action"><Link to={`/collection/${dashboardLine}`}>
          Buka antrean <ArrowRight size={16} />
        </Link></Button>
      </section>

      <div className="dashboard-stats">
        <StatCard label="Debitur terbuka" value={String(openCount).padStart(2, '0')} detail="Lintas lini · contoh" icon={<WalletCards size={18} />} tone="blue" />
        <StatCard label="Perlu tindak lanjut" value={String(priorityDebtors.length).padStart(2, '0')} detail="Dalam tampilan ringkas" icon={<CalendarClock size={18} />} tone="amber" />
        <StatCard label="Janji bayar" value={String(uniqueAccounts.filter((debtor) => debtor.status === 'Janji bayar').length).padStart(2, '0')} detail="Pantau hasil berikutnya" icon={<Clock3 size={18} />} tone="violet" />
        <StatCard label="Selesai" value={String(completedCount).padStart(2, '0')} detail="Status contoh" icon={<Check size={18} />} tone="green" />
      </div>

      <div className="dashboard-panels">
        <Card className="panel-card task-panel">
          <CardHeader className="panel-heading">
            <div><CardTitle>{title}</CardTitle><CardDescription>Simulasi tampilan sesuai jabatan · data contoh</CardDescription></div>
            <Badge variant="outline" className="subtle-badge"><CircleDot size={12} /> {isLeader ? 'Ringkasan tim' : isCreditOfficer ? 'AO Kredit' : 'AO Remedial'}</Badge>
          </CardHeader>
          <CardContent className="task-list">
            {priorityDebtors.map((debtor, index) => (
              <Link to={`/collection/${debtor.line}/${debtor.id}`} className="task-row" key={debtor.id}>
                <div className={`task-priority priority-${index + 1}`}>{String(index + 1).padStart(2, '0')}</div>
                <div className="task-main">
                  <div className="task-title-row"><strong>{debtor.name}</strong><Badge className={`status-badge status-${statusClass(debtor.status)}`}>{debtor.status}</Badge></div>
                  <span>{debtor.account} <i>·</i> {debtor.branch}</span>
                </div>
                <div className="task-meta"><strong>{debtor.daysPastDue} hari</strong><span>{debtor.nextAction}</span></div>
                <ArrowRight className="task-arrow" size={16} />
              </Link>
            ))}
          </CardContent>
            <div className="panel-card-footer">
            <span>Data simulasi untuk review desain</span>
              <Button asChild variant="ghost" size="sm"><Link to={`/collection/${dashboardLine}`}>Lihat daftar <ArrowRight size={14} /></Link></Button>
          </div>
        </Card>

        <div className="dashboard-side-stack">
          <Card className="panel-card portfolio-panel">
            <CardHeader className="panel-heading compact-heading">
              <div><CardTitle>Cakupan lini</CardTitle><CardDescription>Jumlah contoh per lini</CardDescription></div>
              <ShieldAlert size={18} className="panel-icon" />
            </CardHeader>
            <CardContent className="line-coverage-list">
              {accessibleLines.map((line) => {
                const lineDebtors = demoDebtors.filter((debtor) => debtor.line === line)
                const open = lineDebtors.filter((debtor) => debtor.status !== 'Selesai').length
                return <Link className="coverage-row" key={line} to={`/collection/${line}`}>
                  <span className={`line-symbol line-${line}`}>{lineInfo[line].short}</span>
                  <span className="coverage-copy"><strong>{lineInfo[line].label}</strong><small>{open} terbuka dari {lineDebtors.length} contoh</small></span>
                  <ArrowRight size={15} />
                </Link>
              })}
            </CardContent>
          </Card>

          <Card className="panel-card recent-panel">
            <CardHeader className="panel-heading compact-heading">
              <div><CardTitle>Aktivitas terbaru</CardTitle><CardDescription>Riwayat simulasi tersimpan lokal</CardDescription></div>
            </CardHeader>
            <CardContent className="recent-activity-list">
              {activities.slice(0, 3).map((activity) => {
                const debtor = demoDebtors.find((item) => item.id === activity.debtorId)
                return <Link key={activity.id} to={`/collection/${debtor?.line || 'fe'}/${activity.debtorId}/history`} className="recent-activity-row">
                  <span className="activity-timeline-dot" />
                  <span className="recent-activity-copy"><strong>{activity.type} · {activity.result}</strong><small>{debtor?.name || 'Debitur Contoh'} · {formatDateTime(activity.date)}</small></span>
                  <ArrowRight size={14} />
                </Link>
              })}
              {activities.length === 0 && <p className="empty-note">Belum ada aktivitas pada sesi ini.</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      {isLeader && <Card className="panel-card leadership-note"><div className="leadership-icon"><WalletCards size={18} /></div><div><strong>Mode ringkasan pimpinan</strong><p>Komposisi dan angka di atas adalah contoh. Ringkasan tim sebenarnya menunggu sumber data dari API.</p></div><Badge variant="secondary">DATA DEMO</Badge></Card>}
      {!isLeader && <div className="dashboard-footnote"><span>Saldo agregat contoh</span><strong>{formatCurrency(totalBalance)}</strong><span>· bukan angka operasional</span></div>}
    </div>
  )
}

function StatCard({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: React.ReactNode; tone: string }) {
  return <Card className="stat-card"><CardContent className="stat-card-content"><div className={`stat-icon tone-${tone}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-detail">{detail}</span></CardContent></Card>
}

function statusClass(status: string) {
  if (status === 'Janji bayar') return 'promise'
  if (status === 'Dalam pemantauan') return 'monitor'
  if (status === 'Selesai') return 'done'
  return 'followup'
}
