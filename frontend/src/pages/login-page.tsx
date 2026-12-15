import { useState, type FormEvent } from 'react'
import { useTheme } from 'next-themes'
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { appContext } from '@/lib/app-context'
import lightVisitinLogo from '@/assets/visitin-logo-light.jpeg'
import darkVisitinLogo from '@/assets/visitin-logo-dark.jpeg'

type LoginResponse = { status?: number; message?: string; data?: unknown }

export function LoginPage() {
  const [employeeId, setEmployeeId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const basePath = appContext?.basePath || ''
  const { resolvedTheme } = useTheme()
  const logo = resolvedTheme === 'dark' ? darkVisitinLogo : lightVisitinLogo

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!employeeId.trim() || !password) {
      setError('ID pegawai dan password wajib diisi.')
      return
    }

    setError('')
    setLoading(true)
    try {
    const response = await fetch(`${basePath}/index.php?url=api/index&action=login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_peg: employeeId.trim(), password }),
      })
      const result = await response.json() as LoginResponse
      if (!response.ok || result.status !== 200) {
        throw new Error(result.message || 'Login gagal. Periksa ID pegawai dan password.')
      }
      setPassword('')
      window.location.assign(`${basePath}/home`)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Login gagal. Coba kembali.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="login-page">
    <section className="login-context-panel">
      <div className="login-context-content">
        <img className="login-context-logo" src={logo} alt="Visitin" />
        <span className="login-context-overline">VISITIN · COLLECTION</span>
        <h1>Catat kunjungan. Pantau tindak lanjut.</h1>
        <p>Kelola Hapus Buku, BE, FE, dan SC dalam satu ruang kerja.</p>
        <div className="login-segment-badges" aria-label="Lini Collection Visitin">
          <Badge variant="outline" className="login-segment-badge login-segment-blue">BE</Badge>
          <Badge variant="outline" className="login-segment-badge login-segment-red">FE</Badge>
          <Badge variant="outline" className="login-segment-badge login-segment-yellow">SC</Badge>
          <Badge variant="outline" className="login-segment-badge login-segment-green">Hapus Buku</Badge>
        </div>
        <div className="login-access-note"><ShieldCheck size={18} /><div><strong>Akses mengikuti peran Anda</strong><small>Menu dan cakupan kantor ditentukan dari akun pegawai.</small></div></div>
      </div>
      <div className="login-panel-footer"><span>Visitin Collection</span><span>Penagihan</span></div>
    </section>

    <section className="login-form-panel">
      <div className="login-form-wrap">
        <div className="login-mobile-brand"><img className="login-mobile-brand-logo" src={logo} alt="Visitin" /></div>
        <div className="login-heading"><div className="login-context-overline">AKSES PEGAWAI</div><h2>Masuk ke Visitin</h2><p>Gunakan ID pegawai dan password SSO kantor.</p></div>
        <Card className="login-card"><CardContent>
          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {error && <div className="login-error" role="alert"><span className="login-error-mark">!</span><span>{error}</span></div>}
            <div className="login-field"><Label htmlFor="employee-id">ID Pegawai</Label><Input id="employee-id" name="id_peg" autoComplete="username" autoCapitalize="none" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} placeholder="Masukkan ID pegawai" required /></div>
            <div className="login-field"><Label htmlFor="employee-password">Password</Label><div className="password-control"><Input id="employee-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Masukkan password" required /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>
            <Button className="login-submit primary-action" type="submit" disabled={loading}>{loading ? 'Menghubungkan ke SSO…' : <>Masuk <ArrowRight size={16} /></>}</Button>
          </form>
          <div className="login-security-note"><ShieldCheck size={15} /><span>Password diverifikasi melalui layanan SSO kantor.</span></div>
        </CardContent></Card>
        <div className="login-environment-note"><span className="login-env-dot" />Gunakan akun pegawai yang terdaftar.</div>
        <div className="login-mobile-footer">Visitin Collection <span>·</span> Penagihan</div>
      </div>
    </section>
  </main>
}
