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

type Envelope<T> = { status: number; message?: string; data?: T | null }

async function request<T>(basePath: string, action: string, body?: unknown): Promise<T> {
  const response = await fetch(`${basePath.replace(/\/$/, '')}/index.php?url=api/index&action=credit_workflow_${action}`, {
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
