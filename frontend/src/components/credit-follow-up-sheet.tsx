import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, Camera, FileImage, LoaderCircle, Phone, SwitchCamera, Upload, X } from 'lucide-react'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import type { CreditFollowUpDraft, CreditFollowUpPhotoDraft } from '@/lib/credit-workflow-api'
import { appContext } from '@/lib/app-context'
import { loadCreditProducts, type CreditProduct } from '@/lib/credit-products-api'
import { compressPhoto, isSupportedVisitPhoto, maxVisitSourcePhotoBytes } from '@/lib/visit-photo'

type SelectedSurveyPhoto = CreditFollowUpPhotoDraft & { id: string; preview: string; size: number }

type CreditFollowUpSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  customerName: string
  phaseLabel: string
  isPipeline: boolean
  followUpNumber: number
  initialValue: CreditFollowUpDraft
  saving: boolean
  onSubmit: (value: CreditFollowUpDraft, photos: CreditFollowUpPhotoDraft[]) => Promise<void>
}

const methodOptions = [
  { value: 'TELEPON', label: 'Telepon' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'KUNJUNGAN', label: 'Kunjungan' },
  { value: 'LAINNYA', label: 'Lainnya' },
]
const interestOptions = [
  { value: 'BERMINAT', label: 'Berminat' },
  { value: 'MEMPERTIMBANGKAN', label: 'Masih mempertimbangkan' },
  { value: 'TIDAK_BERMINAT', label: 'Tidak berminat' },
  { value: 'BELUM_DIKETAHUI', label: 'Belum diketahui' },
]
const agreementOptions = [
  { value: 'BELUM_DIPUTUSKAN', label: 'Belum ada keputusan' },
  { value: 'SEPAKAT', label: 'Sepakat lanjut' },
  { value: 'TIDAK_SEPAKAT', label: 'Tidak sepakat lanjut' },
]
const nextStepOther = '__LAINNYA__'
const nextStepOptions = [
  { value: 'Hubungi kembali via WhatsApp', label: 'Hubungi kembali via WhatsApp' },
  { value: 'Hubungi kembali via telepon', label: 'Hubungi kembali via telepon' },
  { value: 'Jadwalkan kunjungan ke lokasi', label: 'Jadwalkan kunjungan ke lokasi' },
  { value: 'Kirim simulasi atau informasi produk', label: 'Kirim simulasi atau informasi produk' },
  { value: 'Konfirmasi keputusan calon debitur', label: 'Konfirmasi keputusan calon debitur' },
  { value: nextStepOther, label: 'Lainnya' },
]
const pipelineNextStepOptions = [
  { value: 'Lengkapi berkas pengajuan', label: 'Lengkapi berkas pengajuan' },
  { value: 'Jadwalkan survei', label: 'Jadwalkan survei' },
  { value: 'Tindak lanjuti verifikasi data', label: 'Tindak lanjuti verifikasi data' },
  { value: 'Tindak lanjuti analisis kredit', label: 'Tindak lanjuti analisis kredit' },
  { value: 'Konfirmasi persetujuan kredit', label: 'Konfirmasi persetujuan kredit' },
  { value: 'Jadwalkan akad', label: 'Jadwalkan akad' },
  { value: 'Tindak lanjuti pencairan', label: 'Tindak lanjuti pencairan' },
  { value: nextStepOther, label: 'Lainnya' },
]

export function CreditFollowUpSheet({ open, onOpenChange, customerName, phaseLabel, isPipeline, followUpNumber, initialValue, saving, onSubmit }: CreditFollowUpSheetProps) {
  const [draft, setDraft] = useState<CreditFollowUpDraft>(initialValue)
  const [nextStepChoice, setNextStepChoice] = useState('')
  const [customNextStep, setCustomNextStep] = useState('')
  const [products, setProducts] = useState<CreditProduct[]>([])
  const [productsLoading, setProductsLoading] = useState(false)
  const [photos, setPhotos] = useState<SelectedSurveyPhoto[]>([])
  const [photoError, setPhotoError] = useState('')
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraSwitching, setCameraSwitching] = useState(false)
  const photoInputRef = useRef<HTMLInputElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const cameraOpenRef = useRef(false)
  const cameraSessionRef = useRef(0)
  const activeNextStepOptions = isPipeline ? pipelineNextStepOptions : nextStepOptions

  useEffect(() => {
    if (open) {
      const initialStep = initialValue.next_step.trim()
      const isKnownStep = activeNextStepOptions.some((option) => option.value === initialStep)
      setDraft({ ...initialValue, next_step: '' })
      setPhotos([])
      setPhotoError('')
      setNextStepChoice(isKnownStep ? initialStep : initialStep ? nextStepOther : '')
      setCustomNextStep(isKnownStep ? '' : initialStep)
    }
  }, [open, isPipeline])

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream
  }, [cameraOpen, cameraStream])

  useEffect(() => () => cameraStream?.getTracks().forEach((track) => track.stop()), [cameraStream])

  async function addSurveyPhotos(files: File[]) {
    setPhotoError('')
    const availableSlots = 3 - photos.length
    if (availableSlots <= 0) { setPhotoError('Maksimal 3 foto untuk satu follow-up.'); return }
    if (files.length > availableSlots) { setPhotoError(`Hanya ${availableSlots} foto lagi yang bisa ditambahkan.`); return }
    setPhotoProcessing(true)
    const nextPhotos = [...photos]
    try {
      for (const file of files.slice(0, availableSlots)) {
        if (!isSupportedVisitPhoto(file)) throw new Error('Pilih foto JPG, PNG, WebP, HEIC, atau HEIF.')
        if (file.size > maxVisitSourcePhotoBytes) throw new Error('Ukuran foto asli maksimal 10 MB.')
        const compressed = await compressPhoto(file)
        const baseName = file.name.replace(/\.[^.]+$/, '') || `foto-survey-${Date.now()}`
        nextPhotos.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, data_url: compressed.dataUrl, file_name: `${baseName}.${compressed.mimeType.split('/')[1]}`, mime_type: compressed.mimeType, preview: compressed.dataUrl, size: compressed.blob.size })
      }
      setPhotos(nextPhotos)
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Foto tidak dapat diproses.')
    } finally {
      setPhotoProcessing(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  async function openCamera() {
    setCameraError('')
    const session = ++cameraSessionRef.current
    cameraOpenRef.current = true
    setCameraOpen(true)
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Kamera langsung memerlukan HTTPS atau localhost. Pilih foto dari perangkat sebagai alternatif.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      if (!cameraOpenRef.current || session !== cameraSessionRef.current) { stream.getTracks().forEach((track) => track.stop()); return }
      setCameraFacingMode(stream.getVideoTracks()[0]?.getSettings().facingMode === 'user' ? 'user' : 'environment')
      setCameraStream(stream)
    } catch (error) {
      if (!cameraOpenRef.current || session !== cameraSessionRef.current) return
      const name = error instanceof DOMException ? error.name : ''
      setCameraError(name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan kamera untuk situs ini atau pilih foto dari perangkat.' : 'Kamera tidak dapat dibuka. Pastikan kamera tersedia dan tidak dipakai aplikasi lain.')
    }
  }

  function closeCamera() {
    cameraOpenRef.current = false
    cameraSessionRef.current += 1
    cameraStream?.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    setCameraSwitching(false)
    setCameraOpen(false)
  }

  async function switchCamera() {
    if (!cameraStream || cameraSwitching || !navigator.mediaDevices?.getUserMedia) return
    const session = cameraSessionRef.current
    const previous = cameraFacingMode
    const next = previous === 'environment' ? 'user' : 'environment'
    setCameraSwitching(true)
    setCameraError('')
    cameraStream.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next } }, audio: false })
      if (!cameraOpenRef.current || session !== cameraSessionRef.current) { stream.getTracks().forEach((track) => track.stop()); return }
      setCameraFacingMode(next)
      setCameraStream(stream)
    } catch {
      if (cameraOpenRef.current && session === cameraSessionRef.current) setCameraError('Kamera yang dipilih tidak tersedia. Tutup dialog lalu buka kembali kamera.')
    } finally {
      if (session === cameraSessionRef.current) setCameraSwitching(false)
    }
  }

  function capturePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) { setCameraError('Kamera belum siap. Coba lagi sebentar.'); return }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) { setCameraError('Foto tidak dapat diproses di browser ini.'); return }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(async (blob) => {
      if (!blob) { setCameraError('Foto tidak dapat diproses. Coba ambil ulang.'); return }
      await addSurveyPhotos([new File([blob], `foto-survey-${Date.now()}.webp`, { type: 'image/webp' })])
      closeCamera()
    }, 'image/webp', 0.9)
  }

  useEffect(() => {
    if (!open || isPipeline) return
    let active = true
    setProductsLoading(true)
    void loadCreditProducts((appContext?.basePath || '').replace(/\/$/, ''))
      .then((items) => { if (active) setProducts(items.filter((item) => Boolean(Number(item.is_active)))) })
      .catch(() => { if (active) setProducts([]) })
      .finally(() => { if (active) setProductsLoading(false) })
    return () => { active = false }
  }, [open, isPipeline])

  const productOptions = useMemo(() => {
    const options = products.map((item) => ({ value: item.product_name, label: item.product_name }))
    if (draft.product_name && !options.some((item) => item.value === draft.product_name)) {
      options.unshift({ value: draft.product_name, label: `${draft.product_name} · produk lama` })
    }
    return options
  }, [draft.product_name, products])

  function formatAmount(value: string) {
    if (!value) return ''
    const amount = Number(value)
    return Number.isFinite(amount) ? new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(amount) : ''
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextStep = nextStepChoice === nextStepOther ? customNextStep.trim() : nextStepChoice
    void onSubmit({ ...draft, result: draft.result.trim(), product_name: isPipeline ? '' : draft.product_name.trim(), interest_status: isPipeline ? 'BELUM_DIKETAHUI' : draft.interest_status, agreement_status: isPipeline ? 'BELUM_DIPUTUSKAN' : draft.agreement_status, requested_amount: isPipeline ? '' : draft.requested_amount, pipeline_issue: draft.pipeline_issue.trim(), next_step: nextStep }, isPipeline ? photos.map((photo) => ({ data_url: photo.data_url, file_name: photo.file_name, mime_type: photo.mime_type })) : [])
  }

  const today = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

  return <Sheet open={open} onOpenChange={(nextOpen) => { if (!saving) onOpenChange(nextOpen) }}>
    <SheetContent side="right" className="credit-followup-sheet">
      <SheetHeader className="credit-followup-sheet-header">
        <div className="credit-followup-sheet-heading-icon"><Phone size={17} /></div>
        <div>
          <SheetTitle>Catat follow-up</SheetTitle>
          <SheetDescription>{customerName} · {phaseLabel}</SheetDescription>
        </div>
        <span className="credit-followup-count">Follow-up {followUpNumber}</span>
      </SheetHeader>
      <form className="credit-followup-sheet-form" onSubmit={submit}>
        <div className="credit-followup-date"><CalendarDays size={15} /><span>{today}</span><small>Tanggal dan pencatat tersimpan otomatis</small></div>
        <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Kontak</strong><span>Bagaimana Anda menghubungi calon debitur?</span></div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-method">Metode <span className="credit-followup-required" aria-hidden="true">*</span></Label>
            <FilterMenuSelect id="credit-follow-up-method" value={draft.method} onValueChange={(method) => setDraft({ ...draft, method: method as CreditFollowUpDraft['method'] })} ariaLabel="Pilih metode follow-up" searchable searchPlaceholder="Cari metode…" className="credit-followup-select" options={methodOptions} />
          </div>
          {isPipeline && <div className="credit-field credit-followup-photo-field">
            <Label>Foto survey <span className="credit-followup-optional">(Opsional · maksimal 3 foto)</span></Label>
            <div className="credit-followup-photo-actions"><Button type="button" variant="outline" size="sm" onClick={() => void openCamera()} disabled={photoProcessing || photos.length >= 3}><Camera size={15} />Ambil foto</Button><Button type="button" variant="outline" size="sm" onClick={() => photoInputRef.current?.click()} disabled={photoProcessing || photos.length >= 3}><Upload size={15} />Pilih foto</Button><Input ref={photoInputRef} id="credit-follow-up-photos" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple aria-label="Pilih foto survey dari perangkat" onChange={(event) => void addSurveyPhotos(Array.from(event.target.files || []))} /></div>
            <small>{photoProcessing ? 'Mengompres foto…' : 'Foto JPG, PNG, WebP, HEIC, atau HEIF. Otomatis dikompresi sebelum disimpan.'}</small>
            {photoError && <small className="credit-followup-photo-error" role="alert">{photoError}</small>}
            {photos.length > 0 && <div className="credit-followup-photo-previews">{photos.map((photo) => <div key={photo.id}><img src={photo.preview} alt={photo.file_name} /><span><FileImage size={13} />{photo.file_name} · {Math.ceil(photo.size / 1024)} KB</span><Button type="button" variant="ghost" size="icon-sm" aria-label={`Hapus ${photo.file_name}`} onClick={() => { setPhotos((current) => current.filter((item) => item.id !== photo.id)); setPhotoError('') }}><X size={14} /></Button></div>)}</div>}
          </div>}
        </section>
        {isPipeline && <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Progres pengajuan</strong><span>Catat perkembangan proses kredit dan kendalanya.</span></div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-result">Update proses <span className="credit-followup-required" aria-hidden="true">*</span></Label>
            <Textarea id="credit-follow-up-result" rows={3} maxLength={2000} value={draft.result} onChange={(event) => setDraft({ ...draft, result: event.target.value })} placeholder="Apa yang terjadi pada tindak lanjut ini?" required />
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-pipeline-issue">Kendala <span className="credit-followup-optional">(Opsional)</span></Label>
            <Textarea id="credit-follow-up-pipeline-issue" rows={2} maxLength={2000} value={draft.pipeline_issue} onChange={(event) => setDraft({ ...draft, pipeline_issue: event.target.value })} placeholder="Apa yang masih menghambat proses?" />
          </div>
        </section>}
        {!isPipeline && <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>Respons calon debitur</strong><span>Catat minat dan produk yang dibicarakan.</span></div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-amount">Plafond kebutuhan <span className="credit-followup-optional">(Opsional)</span></Label>
            <Input id="credit-follow-up-amount" inputMode="numeric" value={formatAmount(draft.requested_amount || '')} onChange={(event) => setDraft({ ...draft, requested_amount: event.target.value.replace(/\D/g, '') })} placeholder="Contoh: 50.000.000" />
            <small>Perkiraan dari percakapan, bukan plafon yang disetujui bank.</small>
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-interest">Minat saat ini <span className="credit-followup-required" aria-hidden="true">*</span></Label>
            <FilterMenuSelect id="credit-follow-up-interest" value={draft.interest_status} onValueChange={(interest_status) => setDraft({ ...draft, interest_status: interest_status as CreditFollowUpDraft['interest_status'] })} ariaLabel="Pilih tingkat minat calon debitur" searchable searchPlaceholder="Cari status minat…" className="credit-followup-select" options={interestOptions} />
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-product">Produk yang dibahas <span className="credit-followup-optional">(Opsional)</span></Label>
            <FilterMenuSelect id="credit-follow-up-product" value={draft.product_name} onValueChange={(product_name) => setDraft({ ...draft, product_name })} ariaLabel="Pilih produk yang dibahas" placeholder={productsLoading ? 'Memuat produk…' : 'Pilih produk'} searchable searchPlaceholder="Cari nama produk…" className="credit-followup-select" options={productOptions} />
            {!productsLoading && products.length === 0 && <small>Belum ada produk aktif di Master Produk.</small>}
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-agreement">Keputusan calon debitur <span className="credit-followup-required" aria-hidden="true">*</span></Label>
            <FilterMenuSelect id="credit-follow-up-agreement" value={draft.agreement_status} onValueChange={(agreement_status) => setDraft({ ...draft, agreement_status: agreement_status as CreditFollowUpDraft['agreement_status'] })} ariaLabel="Pilih keputusan calon debitur" searchable searchPlaceholder="Cari keputusan…" className="credit-followup-select" options={agreementOptions} />
            <small>Sepakat berarti bersedia melanjutkan proses pengajuan, belum berarti kredit sudah cair.</small>
          </div>
          <div className="credit-field">
            <Label htmlFor="credit-follow-up-result">Catatan percakapan <span className="credit-followup-required" aria-hidden="true">*</span></Label>
            <Textarea id="credit-follow-up-result" rows={3} maxLength={2000} value={draft.result} onChange={(event) => setDraft({ ...draft, result: event.target.value })} placeholder="Tuliskan respons atau hal penting dari percakapan." required />
          </div>
        </section>}
        <section className="credit-followup-section">
          <div className="credit-followup-section-heading"><strong>{isPipeline ? 'Survei berikutnya' : 'Tindak lanjut berikutnya'} {isPipeline && <span className="credit-followup-section-optional">(Opsional)</span>}</strong><span>{isPipeline ? 'Catat tindakan dan jadwal jika survei lanjutan diperlukan.' : '(Opsional) Isi jika masih perlu menghubungi kembali.'}</span></div>
          <div className="credit-followup-next-grid">
            <div className="credit-field"><Label htmlFor="credit-follow-up-next-step">{isPipeline ? 'Tindakan berikutnya' : 'Rencana'} <span className="credit-followup-optional">(Opsional)</span></Label><FilterMenuSelect id="credit-follow-up-next-step" value={nextStepChoice} onValueChange={(value) => setNextStepChoice(value)} ariaLabel="Pilih rencana tindak lanjut" placeholder={isPipeline ? 'Pilih tindakan berikutnya' : 'Pilih rencana'} className="credit-followup-select" options={activeNextStepOptions} /></div>
            <div className="credit-field"><Label htmlFor="credit-follow-up-next-date">Jadwal <span className="credit-followup-optional">(Opsional)</span></Label><Input id="credit-follow-up-next-date" type="date" value={draft.next_follow_up_date} onChange={(event) => setDraft({ ...draft, next_follow_up_date: event.target.value })} /></div>
            {nextStepChoice === nextStepOther && <div className="credit-field credit-followup-next-custom"><Label htmlFor="credit-follow-up-next-step-other">Rencana lainnya <span className="credit-followup-required" aria-hidden="true">*</span></Label><Input id="credit-follow-up-next-step-other" value={customNextStep} onChange={(event) => setCustomNextStep(event.target.value)} maxLength={255} placeholder="Tulis rencana tindak lanjut" required /></div>}
          </div>
        </section>
        <SheetFooter className="credit-followup-sheet-footer">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Batal</Button>
          <Button type="submit" disabled={saving || !draft.result.trim() || Boolean(photoError)}>{saving ? <><LoaderCircle size={15} className="credit-spinner" />Menyimpan…</> : 'Simpan follow-up'}</Button>
        </SheetFooter>
      </form>
    </SheetContent>
    <Dialog open={cameraOpen} onOpenChange={(nextOpen) => { if (!nextOpen) closeCamera() }}>
      <DialogContent className="credit-followup-camera-dialog">
        <DialogHeader><DialogTitle>Ambil foto survey</DialogTitle><DialogDescription>Foto akan dilampirkan pada follow-up pipeline ini.</DialogDescription></DialogHeader>
        {cameraStream ? <video ref={videoRef} className="credit-followup-camera-preview" autoPlay playsInline muted aria-label="Pratinjau kamera" /> : <div className="credit-followup-camera-state"><Camera size={20} /><span>{cameraError || 'Menunggu kamera dibuka…'}</span></div>}
        {cameraError && cameraStream && <p className="credit-followup-photo-error" role="alert">{cameraError}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={closeCamera}>Batal</Button><Button type="button" variant="outline" onClick={() => void switchCamera()} disabled={!cameraStream || cameraSwitching} aria-label={`Gunakan kamera ${cameraFacingMode === 'environment' ? 'depan' : 'belakang'}`}><SwitchCamera size={15} />{cameraSwitching ? 'Mengganti…' : cameraFacingMode === 'environment' ? 'Kamera depan' : 'Kamera belakang'}</Button><Button type="button" onClick={capturePhoto} disabled={!cameraStream || cameraSwitching || photoProcessing}><Camera size={15} />Ambil foto</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </Sheet>
}
