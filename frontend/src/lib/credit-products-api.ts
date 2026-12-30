import { CreditWorkflowError } from '@/lib/credit-workflow-api'

export type CreditProduct = {
  id: number
  product_code: string
  product_name: string
  description: string | null
  is_active: number | boolean
  created_at: string
  updated_at: string | null
}
export type CreditProductRequirement = {
  id: number
  product_id: number
  requirement_name: string
  requirement_type: 'BERKAS' | 'DATA'
  guidance: string | null
  is_required: number | boolean
  sort_order: number
  is_active: number | boolean
}

type Envelope<T> = { status: number; message?: string; data?: T | null }

async function request<T>(basePath: string, action: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  const params = new URLSearchParams({ action: `credit_workflow_${action}`, ...(query || {}) })
  const response = await fetch(`${basePath.replace(/\/$/, '')}/index.php?url=api/index&${params}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let payload: Envelope<T>
  try { payload = await response.json() as Envelope<T> }
  catch { throw new CreditWorkflowError('Respons Master Produk tidak dapat dibaca.', response.status) }
  if (!response.ok || payload.status < 200 || payload.status >= 300 || payload.data === undefined) {
    throw new CreditWorkflowError(payload.message || 'Permintaan Master Produk gagal.', response.status)
  }
  return payload.data as T
}

export function loadCreditProducts(basePath: string) {
  return request<CreditProduct[]>(basePath, 'products')
}

export function saveCreditProduct(basePath: string, product: Pick<CreditProduct, 'product_code' | 'product_name' | 'description' | 'is_active'> & { id?: number }) {
  return request<CreditProduct>(basePath, 'product_save', product)
}

export function loadCreditProductRequirements(basePath: string, productId: number) {
  return request<CreditProductRequirement[]>(basePath, 'product_requirements', undefined, { product_id: String(productId) })
}

export function saveCreditProductRequirement(basePath: string, requirement: Omit<CreditProductRequirement, 'id' | 'sort_order'> & { id?: number }) {
  return request<CreditProductRequirement>(basePath, 'product_requirement_save', requirement)
}
