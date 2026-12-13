import type { Farm, Product } from '../types/models'
import demoSeedless3kg from '../assets/demo/seedless-grape-3kg.webp'
import demoSeedless5kg from '../assets/demo/seedless-grape-5kg.webp'
import { isDevAuthBypass } from './devAuthBypass'

/** 데모 세션·상품 fixture 에 쓰는 내부 farm id (URL 에는 안 씀). */
export const DEMO_ORDER_CREATE_FARM_ID = '1efdc56d-97a1-4b68-9978-adfcbc4616fb'

/** 공개 데모 경로. */
export const DEMO_ORDER_CREATE_PATH = '/demo'

const DEMO_TS = '2026-01-01T00:00:00.000Z'

/**
 * 배포: `VITE_ORDER_CREATE_DEMO_TOKEN` 있을 때만 `/demo` 활성.
 * 로컬(`npm run dev`): 토큰 없이도 `/demo` 를 연다.
 */
export function isOrderCreateDemoConfigured(): boolean {
  if (import.meta.env.DEV) return true
  return Boolean(import.meta.env.VITE_ORDER_CREATE_DEMO_TOKEN?.trim())
}

/** `/demo` 및 하위 농가 어드민 데모 경로. */
export function isDemoFarmPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  return path === DEMO_ORDER_CREATE_PATH || path.startsWith(`${DEMO_ORDER_CREATE_PATH}/`)
}

/** @deprecated isDemoFarmPath 사용 */
export function isDemoOrderCreatePath(pathname: string): boolean {
  return isDemoFarmPath(pathname)
}

/** 예전 긴 admin 농가 URL → /demo 로 보낸다. */
export function isLegacyDemoOrderCreatePath(farmId: string, pathname: string): boolean {
  if (!farmId || farmId !== DEMO_ORDER_CREATE_FARM_ID) return false
  return (
    pathname === `/admin/farms/${DEMO_ORDER_CREATE_FARM_ID}/orders/new` ||
    pathname.endsWith(`/farms/${DEMO_ORDER_CREATE_FARM_ID}/orders/new`)
  )
}

/** 지금 URL이 공개 농가 데모일 때 (로컬은 토큰 없이도 true). */
export function isOrderCreateDemoMode(pathname?: string): boolean {
  if (!isOrderCreateDemoConfigured()) return false
  const path = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '')
  return isDemoFarmPath(path)
}

export function orderCreateDemoToken(): string | null {
  const token = import.meta.env.VITE_ORDER_CREATE_DEMO_TOKEN?.trim()
  return token || null
}

/** 서버 `demo_order_auth._QUOTA_EXCEEDED` 와 동일. */
export const DEMO_QUOTA_EXCEEDED_MESSAGE = '데모 호출 횟수를 모두 사용했습니다.'

export function isDemoQuotaExceededMessage(message: unknown): boolean {
  return typeof message === 'string' && message === DEMO_QUOTA_EXCEEDED_MESSAGE
}

/**
 * parse/match/epost/juso 를 Vite `/__dev/*` 프록시로 보낼지.
 * 로컬 데모에 서버 토큰이 없으면 프록시, 있으면 실서버 RPC.
 */
export function shouldUseViteOrderDevProxy(): boolean {
  if (!import.meta.env.DEV) return false
  if (isOrderCreateDemoMode()) return !orderCreateDemoToken()
  return isDevAuthBypass()
}

/** 공개 스토어 데모 경로 (농가 어드민 셸 밖). */
export const DEMO_STORE_PATH = '/demo/store'

export const DEMO_FARM: Farm = {
  id: DEMO_ORDER_CREATE_FARM_ID,
  slug: 'haetsal',
  name: '햇살과원',
  owner_user_id: '00000000-0000-4000-8000-0000000000de',
  location: '경기 이천',
  product_summary: '캠벨·샤인머스켓 포도',
  description: '데모용 가상 농가입니다. 장바구니까지 체험할 수 있고, 실제 주문·결제는 되지 않습니다.',
  kakao_channel_url: null,
  phone: '031-000-0000',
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
  list_sort_order: 0,
  delivery_days: [],
  carrier_id: 'kr.epost',
  daily_qty_limit: 0,
  created_at: DEMO_TS,
  updated_at: DEMO_TS,
}

function demoProduct(
  partial: Pick<Product, 'id' | 'name' | 'price' | 'sort_order'> &
    Partial<Pick<Product, 'image_url' | 'description' | 'list_price'>>,
): Product {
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

/**
 * 데모 전용 상품 카탈로그.
 * 사진은 `src/assets/demo/` 에 번들된 더미 파일이다. 런타임에 DB·농가 API 를 읽지 않는다.
 */
export const DEMO_PRODUCTS: Product[] = [
  demoProduct({
    id: 'demo-product-seedless-3kg',
    name: '씨없는 포도 3kg',
    price: 40000,
    sort_order: 1,
    image_url: demoSeedless3kg,
    description: '데모용 샘플 상품입니다.',
  }),
  demoProduct({
    id: 'demo-product-seedless-5kg',
    name: '씨없는 포도 5kg',
    price: 55000,
    sort_order: 2,
    image_url: demoSeedless5kg,
    description: '데모용 샘플 상품입니다.',
  }),
]
