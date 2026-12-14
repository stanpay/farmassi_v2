import type { OrderRow } from './orders'
import type { OrderStatus } from '../types/models'
import { digitsOnly } from './phone'

const STORAGE_PREFIX = 'farmassi:demo-farm-orders:'
/** 올리면 기존 데모 주문을 한 번 비운다(영상용 초기화). */
const DEMO_ORDERS_EPOCH = '2026-12-absurd-address'

/** 데모 주문 시각 — 영상 녹화용으로 8월로 고정. */
const DEMO_BASE_TIME = Date.parse('2026-08-15T10:00:00+09:00')

/** 이미 저장된 데모 주문에 우편번호가 비어 있으면 주소로 채운다. */
const DEMO_ZONE_BY_ADDRESS: [RegExp, string][] = [
  [/별나라|무지개로|허구아파트/, '00001'],
  [/테스트시|가짜길|샘플빌딩/, '00002'],
  [/달나라|방앗간|허구타운/, '00003'],
]

/** 상세가 기본주소에 붙어 저장된 데모 건을 다시 나눈다. */
const DEMO_ADDRESS_SPLIT: [RegExp, string, string][] = [
  [/무지개로\s*12/, '별나라시 구름구 무지개로 12', '허구아파트 701호'],
  [/가짜길\s*로?\s*8/, '테스트시 데모구 가짜길로 8', '샘플빌딩 22층 2201호'],
  [/방앗간로\s*99/, '달나라시 토끼구 방앗간로 99', '허구타운APT 303동 1502호'],
]

function withDemoZonecode(row: OrderRow): OrderRow {
  if (row.zonecode && /^\d{5}$/.test(String(row.zonecode))) return row
  const address = row.address ?? ''
  for (const [re, zip] of DEMO_ZONE_BY_ADDRESS) {
    if (re.test(address)) return { ...row, zonecode: zip }
  }
  return row
}

function withDemoAddressParts(row: OrderRow): OrderRow {
  let next = withDemoZonecode(row)
  // 데모 테스트시 건은 도수진과 같은 연락처로 묶어 재구매 고객 1명만 만든다.
  if (/테스트시|가짜길|샘플빌딩/.test(next.address ?? '')) {
    next = {
      ...next,
      recipient_name: '도수진',
      recipient_phone: '010-1111-2222',
    }
  }
  if (next.address_detail?.trim()) return next

  for (const [re, base, detail] of DEMO_ADDRESS_SPLIT) {
    if (re.test(next.address ?? '')) {
      return { ...next, address: base, address_detail: detail }
    }
  }

  // 도로 번지 뒤 동·호 / N호 를 상세로 분리
  const match = (next.address ?? '').match(
    /^(.*?\d(?:-\d+)?)\s+((?:[가-힣A-Za-z0-9]+\s*)*(?:아파트|APT|Apt|빌라)?\s*\d+\s*동\s*\d+\s*호|.+\s*\d+\s*호)$/i,
  )
  if (match) {
    return { ...next, address: match[1].trim(), address_detail: match[2].trim() }
  }
  return next
}

/**
 * 데모: 도수진 별나라 건이 재주문으로 보이도록 테스트시 건을 하루 전으로 둔다.
 */
function ensureDemoReorderHistory(orders: OrderRow[]): OrderRow[] {
  const phone = '01011112222'
  const group = orders.filter((row) => digitsOnly(row.recipient_phone ?? '') === phone)
  if (group.length < 2) return orders

  const earlierAddr = group.find((row) => /테스트시|가짜길|샘플빌딩/.test(row.address ?? ''))
  const laterAddr = group.find((row) => /별나라|무지개로|허구아파트/.test(row.address ?? ''))
  if (!earlierAddr || !laterAddr) return orders
  if (earlierAddr.created_at < laterAddr.created_at) return orders

  const earlier = new Date(new Date(laterAddr.created_at).getTime() - 24 * 60 * 60 * 1000).toISOString()
  return orders.map((row) => (row.id === earlierAddr.id ? { ...row, created_at: earlier } : row))
}

function demoCreatedAt(index: number): string {
  // 같은 배치 안에서는 index 가 클수록 조금 더 나중(분 단위)
  return new Date(DEMO_BASE_TIME + index * 60_000).toISOString()
}

export type DemoDraftInput = {
  id: string
  recipientName: string
  phone: string
  address: string
  addressDetail?: string
  zonecode: string
  product: string
  productId?: string | null
  quantity: number
  senderName?: string
  senderPhone?: string
  depositorName: string
  memo: string
  unitPrice: number
}

function storageKey(farmId: string) {
  return `${STORAGE_PREFIX}${farmId}`
}

function epochKey(farmId: string) {
  return `${STORAGE_PREFIX}epoch:${farmId}`
}

/** 에폭이 바뀌면 해당 농가 데모 주문을 비운다. */
function wipeIfEpochChanged(farmId: string) {
  const key = epochKey(farmId)
  if (sessionStorage.getItem(key) === DEMO_ORDERS_EPOCH) return
  sessionStorage.removeItem(storageKey(farmId))
  sessionStorage.setItem(key, DEMO_ORDERS_EPOCH)
}

export function clearDemoFarmOrders(farmId?: string) {
  if (farmId) {
    sessionStorage.removeItem(storageKey(farmId))
    return
  }
  for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(STORAGE_PREFIX) && !key.includes(':epoch:')) {
      sessionStorage.removeItem(key)
    }
  }
}

export function loadDemoFarmOrders(farmId: string): OrderRow[] {
  try {
    wipeIfEpochChanged(farmId)
    const raw = sessionStorage.getItem(storageKey(farmId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as OrderRow[]
    if (!Array.isArray(parsed)) return []
    return ensureDemoReorderHistory(parsed.map(withDemoAddressParts))
  } catch {
    return []
  }
}

export function saveDemoFarmOrders(farmId: string, orders: OrderRow[]) {
  sessionStorage.setItem(storageKey(farmId), JSON.stringify(orders))
}

export function appendDemoFarmOrders(farmId: string, drafts: DemoDraftInput[]): OrderRow[] {
  const stamp = '26081510'
  const created = drafts.map((draft, index) => {
    const amount = draft.unitPrice * draft.quantity
    const orderId = `demo-${draft.id}`
    const at = demoCreatedAt(index)
    const row: OrderRow = {
      id: orderId,
      order_no: `DEMO-${stamp}-${String(index + 1).padStart(2, '0')}`,
      farm_id: farmId,
      customer_id: 'demo-customer',
      status: 'pending_deposit',
      recipient_name: draft.recipientName,
      recipient_phone: draft.phone,
      zonecode: draft.zonecode || null,
      address: draft.address,
      address_detail: draft.addressDetail?.trim() || null,
      request_memo: draft.memo || null,
      total_amount: amount,
      deposit_due_amount: amount,
      deposit_code: `D${String(100000 + index)}`.slice(0, 6),
      deposit_confirmed_at: null,
      deposit_confirmed_by: null,
      deposit_provider: null,
      depositor_name:
        draft.depositorName.trim() ||
        draft.senderName?.trim() ||
        draft.recipientName,
      depositor_phone: draft.senderPhone?.trim() || null,
      sender_name: draft.senderName?.trim() || null,
      sender_phone: draft.senderPhone?.trim() || null,
      sender_address: null,
      sender_zonecode: null,
      sender_address_detail: null,
      shipping_fee: 0,
      requested_ship_date: null,
      created_at: at,
      updated_at: at,
      order_items: [
        {
          id: `${orderId}-item`,
          order_id: orderId,
          product_id: draft.productId ?? null,
          product_name: draft.product,
          unit: null,
          unit_price: draft.unitPrice,
          quantity: draft.quantity,
          line_amount: amount,
        },
      ],
      shipments: [],
    }
    return row
  })

  const next = [...created, ...loadDemoFarmOrders(farmId)]
  saveDemoFarmOrders(farmId, next)
  return next
}

export function updateDemoFarmOrderStatus(farmId: string, orderId: string, status: OrderStatus) {
  if (!orderId.startsWith('demo-')) return loadDemoFarmOrders(farmId)
  const next = loadDemoFarmOrders(farmId).map((row) =>
    row.id === orderId ? { ...row, status, updated_at: new Date().toISOString() } : row,
  )
  saveDemoFarmOrders(farmId, next)
  return next
}

export function isDemoFarmOrderId(orderId: string) {
  return orderId.startsWith('demo-')
}

/**
 * 송장·입금·주문 탭이 비지 않도록 샘플을 한 번 넣는다.
 * 이미 demo 주문이 있으면 건드리지 않는다.
 */
export function ensureDemoFarmWorkspaceSeed(farmId: string) {
  if (typeof sessionStorage === 'undefined') return
  if (loadDemoFarmOrders(farmId).length > 0) return

  appendDemoFarmOrders(farmId, [
    {
      id: 'seed-paid-1',
      recipientName: '홍길동',
      phone: '010-2000-0001',
      address: '별나라시 구름구 무지개로 12',
      addressDetail: '허구아파트 101동 1001호',
      zonecode: '00001',
      product: '씨없는 포도 3kg',
      productId: 'demo-product-seedless-3kg',
      quantity: 1,
      senderName: '햇살과원',
      senderPhone: '010-1111-0000',
      depositorName: '홍길동',
      memo: '',
      unitPrice: 40000,
    },
    {
      id: 'seed-paid-2',
      recipientName: '김영희',
      phone: '010-2000-0002',
      address: '테스트시 데모구 가짜길로 8',
      addressDetail: '샘플빌딩 22층 2201호',
      zonecode: '00002',
      product: '씨없는 포도 3kg',
      productId: 'demo-product-seedless-3kg',
      quantity: 1,
      senderName: '박민정',
      senderPhone: '010-2000-0004',
      depositorName: '박민정',
      memo: '월요일 출고',
      unitPrice: 40000,
    },
    {
      id: 'seed-pending-1',
      recipientName: '이철수',
      phone: '010-2000-0003',
      address: '달나라시 토끼구 방앗간로 99',
      addressDetail: '허구타운APT 303동 1502호',
      zonecode: '00003',
      product: '씨없는 포도 5kg',
      productId: 'demo-product-seedless-5kg',
      quantity: 1,
      senderName: '이철수',
      senderPhone: '010-2000-0003',
      depositorName: '이철수',
      memo: '',
      unitPrice: 55000,
    },
  ])
  updateDemoFarmOrderStatus(farmId, 'demo-seed-paid-1', 'paid')
  updateDemoFarmOrderStatus(farmId, 'demo-seed-paid-2', 'paid')
}
