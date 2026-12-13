import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, MapPinned, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { appContext } from '@/lib/app-context'

type LoginResponse = { status?: number; message?: string; data?: unknown }

export function LoginPage() {
  const navigate = useNavigate()
  const [employeeId, setEmployeeId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(appContext?.loginError || '')
  const [loading, setLoading] = useState(false)
  const basePath = appContext?.basePath || ''

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!employeeId.trim() || !password) {
      setError('ID pegawai dan password wajib diisi.')
      return
    }

    setError('')
    setLoading(true)
    try {
      const response = await fetch(`${basePath}/api/?action=login`, {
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
      if (appContext?.basePath) {
        window.location.assign(`${appContext.basePath}/home`)
      } else {
        navigate('/', { replace: true })
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Login gagal. Coba kembali.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="login-page">
    <section className="login-context-panel">
      <div className="login-brand"><div className="brand-mark"><MapPinned size={20} strokeWidth={2.4} /></div><div className="brand-copy"><span className="brand-name">Visitin</span><span className="brand-subtitle">Collection</span></div></div>
      <div className="login-context-content">
        <div className="login-context-icon"><ShieldCheck size={25} /></div>
        <span className="login-context-overline">Visitin · Penagihan</span>
        <h1>Tindak lanjut yang lebih terarah.</h1>
        <p>Ruang kerja untuk memantau Hapus Buku, BE, FE, dan SC sesuai peran Anda.</p>
        <div className="login-benefits"><Benefit title="Satu ruang kerja" text="Antrean dan riwayat aktivitas dalam satu tampilan." /><Benefit title="Akses sesuai peran" text="Menu dan cakupan kerja mengikuti hak akses Anda." /><Benefit title="Siap untuk lapangan" text="Tampilan responsif untuk laptop, tablet, dan ponsel." /></div>
      </div>
      <div className="login-panel-footer"><span>Visitin Collection</span><span>MVP 1 · Penagihan</span></div>
    </section>

    <section className="login-form-panel">
      <div className="login-form-wrap">
        <div className="login-mobile-brand"><div className="brand-mark"><MapPinned size={19} strokeWidth={2.4} /></div><div className="brand-copy"><span className="brand-name">Visitin</span><span className="brand-subtitle">Collection</span></div></div>
        <div className="login-heading"><div className="login-context-overline">SELAMAT DATANG</div><h2>Masuk ke Visitin</h2><p>Gunakan ID pegawai dan password SSO Anda.</p></div>
        <Card className="login-card"><CardContent>
          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {error && <div className="login-error" role="alert"><span className="login-error-mark">!</span><span>{error}</span></div>}
            <div className="login-field"><Label htmlFor="employee-id">ID Pegawai</Label><Input id="employee-id" name="id_peg" autoComplete="username" autoCapitalize="none" autoFocus value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} placeholder="Contoh: 102-119" required /></div>
            <div className="login-field"><Label htmlFor="employee-password">Password</Label><div className="password-control"><Input id="employee-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Masukkan password" required /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>
            <Button className="login-submit primary-action" type="submit" disabled={loading}>{loading ? 'Menghubungkan ke SSO…' : <>Masuk <ArrowRight size={16} /></>}</Button>
          </form>
          <div className="login-security-note"><ShieldCheck size={15} /><span>Login diamankan melalui SSO. Token tidak disimpan di browser.</span></div>
        </CardContent></Card>
        <div className="login-environment-note"><span className="login-env-dot" />Mode autentikasi mengikuti konfigurasi server untuk lokal atau production.</div>
        <div className="login-mobile-footer">Visitin Collection <span>·</span> MVP 1 Penagihan</div>
      </div>
    </section>
  </main>
}

function Benefit({ title, text }: { title: string; text: string }) {
  return <div className="login-benefit"><span><ShieldCheck size={15} /></span><div><strong>{title}</strong><small>{text}</small></div></div>
}
