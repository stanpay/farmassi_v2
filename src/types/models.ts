/**
 * super_admin: 플랫폼 관리 + 모든 농가 (슈퍼어드민).
 * 일반 어드민은 역할이 아니라 농가 연결(farm_members)로 정해진다 — customer 그대로.
 */
export type ProfileRole = 'customer' | 'super_admin'
export type FarmMemberRole = 'owner' | 'staff'
export type OrderStatus =
  | 'pending_deposit'
  | 'paid'
  | 'packing'
  | 'shipping'
  | 'completed'
  | 'cancelled'
export type NotificationType = 'order_created' | 'deposit_confirmed' | 'shipment_requested'
export type DepositProvider = 'manual' | 'gnd' | 'hecto' | 'banksalad' | 'codef' | 'bankda' | 'callback'
export type ShipmentStatus = 'draft' | 'requested' | 'printed' | 'registered' | 'cancelled'
export type MatchStatus = 'unmatched' | 'matched' | 'ignored'
export type ProductSaleStatus = 'on_sale' | 'coming_soon' | 'sold_out' | 'hidden' | 'inquiry'

export const PRODUCT_SALE_STATUS_OPTIONS: { value: ProductSaleStatus; label: string }[] = [
  { value: 'on_sale', label: '판매중' },
  { value: 'coming_soon', label: '판매 예정' },
  { value: 'sold_out', label: '품절' },
  { value: 'inquiry', label: '별도 문의' },
  { value: 'hidden', label: '숨김' },
]

export const PRODUCT_SALE_STATUS_LABEL: Record<ProductSaleStatus, string> = {
  on_sale: '판매중',
  coming_soon: '판매 예정',
  sold_out: '품절',
  inquiry: '별도 문의',
  hidden: '숨김',
}

export interface Profile {
  id: string
  role: ProfileRole
  display_name: string | null
  phone: string | null
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface FarmLandingBlock {
  id: string
  image_url: string | null
  body: string
}

export function parseLandingBlocks(value: unknown): FarmLandingBlock[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    const body = typeof row.body === 'string' ? row.body : ''
    const image_url = typeof row.image_url === 'string' && row.image_url.trim() ? row.image_url : null
    if (!body.trim() && !image_url) return []
    const id = typeof row.id === 'string' && row.id ? row.id : `block-${index}`
    return [{ id, image_url, body }]
  })
}

export interface Farm {
  id: string
  slug: string
  name: string
  owner_user_id: string
  location: string | null
  product_summary: string | null
  description: string | null
  kakao_channel_url: string | null
  /** 알리고 카카오 채널 senderkey. 없으면 팜어시 채널로 알림톡을 보낸다. */
  aligo_sender_key?: string | null
  phone: string | null
  mobile_phone: string | null
  address: string | null
  address_zonecode: string | null
  address_detail: string | null
  map_url: string | null
  share_text: string | null
  /** 콜백문자 규칙·제외 번호. 자동 발신 스위치는 기기에만 있다. */
  auto_sms?: Record<string, unknown>
  landing_blocks: FarmLandingBlock[]
  bank_name: string
  account_number: string
  account_holder: string
  is_active: boolean
  /** 메인 농가 목록 노출 여부. false 여도 slug 주소로는 들어갈 수 있다. */
  is_listed: boolean
  /** 메인(/) 농가 목록 정렬 순서. 작을수록 위. */
  list_sort_order?: number
  /** 배송 가능 요일 (0=일 … 6=토). 빈 배열이면 설정 안 함. */
  delivery_days: number[]
  /** 농가 기본 택배사 (Delivery Tracker carrierId). 송장 엑셀 양식을 정한다. */
  carrier_id: string
  /** 농가 일일 주문 수량 한도. 넘어도 주문은 받고 화면 경고만. */
  daily_qty_limit: number
  created_at: string
  updated_at: string
}

export interface FarmMember {
  farm_id: string
  user_id: string
  member_role: FarmMemberRole
  created_at: string
}

export interface Product {
  id: string
  farm_id: string
  name: string
  /** 실제로 받는 금액. 주문 금액 계산은 전부 이 값을 쓴다. */
  price: number
  /** 할인 전 원래 가격. price 보다 클 때만 취소선으로 표시한다. */
  list_price: number | null
  /** 수량 구간별 배송비 [{qty, fee}]. 빈 배열이면 상품가에 포함(0원). */
  shipping_fees: { qty: number; fee: number }[]
  unit: string | null
  description: string | null
  image_url: string | null
  is_active: boolean
  sale_status: ProductSaleStatus
  sort_order: number
  parcel_weight_kg: string
  parcel_volume_cm: string
  parcel_content_code: string
  parcel_delivery_type: string
  /** 상품 일일 주문 수량 한도. 넘어도 주문은 받고 화면 경고만. */
  daily_qty_limit: number
  /** 1회 주문에서 이 상품을 담을 수 있는 한도. 넘어도 주문은 받고 화면 경고만. */
  per_order_qty_limit: number
  created_at: string
  updated_at: string
}

export function productSaleStatus(product: Pick<Product, 'sale_status' | 'is_active'>): ProductSaleStatus {
  return product.sale_status ?? (product.is_active ? 'on_sale' : 'hidden')
}

export function isProductOrderable(product: Pick<Product, 'sale_status' | 'is_active'>) {
  return productSaleStatus(product) === 'on_sale'
}

export interface SavedAddress {
  id: string
  user_id: string
  recipient_name: string
  phone: string
  zonecode: string | null
  address: string
  address_detail: string | null
  is_default: boolean
  last_used_at: string | null
  created_at: string
  updated_at: string
}

export interface Order {
  id: string
  order_no: string
  farm_id: string
  /** 주문한 손님. 농가가 직접 추가한 주문(source = farm_manual)은 null */
  customer_id: string | null
  /** 주문 경로. store = 손님이 스토어에서, farm_manual = 농가가 직접 추가 */
  source?: 'store' | 'farm_manual'
  /** 주문을 만든 사람과 그때의 이름 */
  created_by?: string | null
  created_by_name?: string | null
  status: OrderStatus
  recipient_name: string
  recipient_phone: string
  zonecode: string | null
  address: string
  address_detail: string | null
  request_memo: string | null
  total_amount: number
  deposit_due_amount: number
  deposit_code: string
  deposit_confirmed_at: string | null
  deposit_confirmed_by: string | null
  deposit_provider: string | null
  /** 손님이 적은 입금자명. 자동 대사의 후보로 쓴다. */
  depositor_name: string | null
  /** 입금자 연락처. 주문완료 알림톡 수신에 우선 쓴다. */
  depositor_phone: string | null
  /** 보내는 분. 받는 분과 다를 수 있어 따로 받는다 (선물). */
  sender_name: string | null
  sender_phone: string | null
  sender_address: string | null
  sender_zonecode: string | null
  sender_address_detail: string | null
  /** 주문 전체 배송비. total_amount 에 이미 포함돼 있다. */
  shipping_fee: number
  /** 손님이 고른 출고일. null 이면 가장 이른 출고일에 나간다. */
  requested_ship_date: string | null
  /** 입금완료가 된 시각. 이 값이 생기기 전 주문은 null */
  paid_at?: string | null
  created_at: string
  updated_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  unit: string | null
  unit_price: number
  quantity: number
  line_amount: number
  product?: Pick<Product, 'parcel_weight_kg' | 'parcel_volume_cm' | 'parcel_content_code' | 'parcel_delivery_type'> | null
}

export interface OrderWithItems extends Order {
  items: OrderItem[]
  farm?: Farm | null
}

export interface AppNotification {
  id: string
  user_id: string
  farm_id: string | null
  order_id: string | null
  type: NotificationType
  title: string
  body: string
  is_read: boolean
  created_at: string
}

/** 송장에 담긴 주문 상품·수량 (다중 송장). */
export interface ShipmentItem {
  id?: string
  shipment_id?: string
  order_item_id: string
  quantity: number
}

export interface Shipment {
  id: string
  order_id: string
  provider: string
  status: ShipmentStatus
  tracking_number: string | null
  request_payload: Record<string, unknown> | null
  response_payload: Record<string, unknown> | null
  requested_at: string | null
  created_at: string
  updated_at: string
  /** Delivery Tracker 택배사 ID (직접 등록한 송장). kr.epost 등 */
  carrier_id?: string | null
  /** Delivery Tracker 마지막 이벤트 */
  tracker_status?: string | null
  tracker_status_name?: string | null
  tracker_description?: string | null
  tracker_event_at?: string | null
  tracker_checked_at?: string | null
  tracker_error?: string | null
  /** 택배사 접수 확인 → 배송중·배송시작 알림톡 처리 시각 */
  started_at?: string | null
  /** 배송시작: 택배사 기록 중 가장 이른 것 */
  tracker_first_event_at?: string | null
  tracker_first_event_name?: string | null
  /** 접수 확인 경로: webhook / poll / register */
  started_via?: string | null
  /** Delivery Tracker 웹훅 만료 시각 (걸려 있으면 미래) */
  tracker_webhook_expires_at?: string | null
  tracker_webhook_error?: string | null
  tracker_webhook_last_at?: string | null
  /** 배달완료 처리 시각 */
  delivered_at?: string | null
  /** 이 송장에 담긴 주문 상품 (쿼리에서 shipment_items 를 임베드했을 때) */
  shipment_items?: ShipmentItem[] | null
}

export interface DepositTransaction {
  id: string
  farm_id: string | null
  provider: DepositProvider
  occurred_at: string
  amount: number
  depositor_name: string | null
  raw_payload: Record<string, unknown> | null
  matched_order_id: string | null
  match_status: MatchStatus
  created_at: string
}


/** 배송 일시정지 구간. 관리자와 농가가 각각 걸 수 있고 겹치면 합산된다. */
export interface ShippingPause {
  id: string
  farm_id: string
  start_date: string
  end_date: string
  reason: string | null
  created_at: string
}

export interface Holiday {
  holiday_date: string
  name: string
}
