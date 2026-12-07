import type { Farm, Product } from '../types/models'

/** 배포 데모로 공개하는 농가. 이 id 의 orders/new 만 로그인 없이 연다. */
export const DEMO_ORDER_CREATE_FARM_ID = '1efdc56d-97a1-4b68-9978-adfcbc4616fb'

const DEMO_TS = '2026-01-01T00:00:00.000Z'

/** 프론트에 데모 토큰이 있을 때만 가드·레이아웃을 연다. */
export function isOrderCreateDemoConfigured(): boolean {
  return Boolean(import.meta.env.VITE_ORDER_CREATE_DEMO_TOKEN?.trim())
}

export function isDemoOrderCreatePath(farmId: string, pathname: string): boolean {
  if (!farmId || farmId !== DEMO_ORDER_CREATE_FARM_ID) return false
  return (
    pathname === `/admin/farms/${DEMO_ORDER_CREATE_FARM_ID}/orders/new` ||
    pathname.endsWith(`/farms/${DEMO_ORDER_CREATE_FARM_ID}/orders/new`)
  )
}

/** 토큰이 있고 지금 URL이 데모 주문 추가일 때. */
export function isOrderCreateDemoMode(farmId?: string, pathname?: string): boolean {
  if (!isOrderCreateDemoConfigured()) return false
  const id = farmId ?? pathnameFarmId()
  const path = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '')
  return isDemoOrderCreatePath(id, path)
}

function pathnameFarmId(): string {
  if (typeof window === 'undefined') return ''
  const match = window.location.pathname.match(/\/farms\/([^/]+)\/orders\/new\/?$/)
  return match?.[1] ?? ''
}

export function orderCreateDemoToken(): string | null {
  const token = import.meta.env.VITE_ORDER_CREATE_DEMO_TOKEN?.trim()
  return token || null
}

export const DEMO_FARM: Farm = {
  id: DEMO_ORDER_CREATE_FARM_ID,
  slug: 'demo-order-create',
  name: '탁이네 농원 (데모)',
  owner_user_id: '00000000-0000-4000-8000-0000000000de',
  location: null,
  product_summary: '포도',
  description: null,
  kakao_channel_url: null,
  phone: null,
  mobile_phone: null,
  address: null,
  address_zonecode: null,
  address_detail: null,
  map_url: null,
  share_text: null,
  landing_blocks: [],
  bank_name: '',
  account_number: '',
  account_holder: '',
  is_active: true,
  is_listed: false,
  delivery_days: [],
  daily_qty_limit: 0,
  created_at: DEMO_TS,
  updated_at: DEMO_TS,
}

function demoProduct(partial: Pick<Product, 'id' | 'name' | 'price' | 'sort_order'>): Product {
  return {
    farm_id: DEMO_ORDER_CREATE_FARM_ID,
    list_price: null,
    shipping_fees: [],
    unit: null,
    description: null,
    image_url: null,
    is_active: true,
    sale_status: 'on_sale',
    parcel_weight_kg: '5',
    parcel_volume_cm: '',
    parcel_content_code: '',
    parcel_delivery_type: '',
    daily_qty_limit: 0,
    per_order_qty_limit: 0,
    created_at: DEMO_TS,
    updated_at: DEMO_TS,
    ...partial,
  }
}

/** placeholder 메시지(포도 5kg 등)와 맞출 판매중 카탈로그. */
export const DEMO_PRODUCTS: Product[] = [
  demoProduct({
    id: 'demo-product-grape-5kg',
    name: '포도 5kg',
    price: 35000,
    sort_order: 1,
  }),
  demoProduct({
    id: 'demo-product-grape-3kg',
    name: '포도 3kg',
    price: 25000,
    sort_order: 2,
  }),
]
