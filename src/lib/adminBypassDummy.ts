/**
 * 로컬 `VITE_DEV_BYPASS_AUTH` 는 화면만 관리자로 보여 준다.
 * API 토큰이 없거나 만료면 입금·송장·카카오는 RLS 때문에 빈 목록이 된다.
 * 그때 실제 농가 id 에 맞춰 미리보기 행을 붙여 농가 필터를 확인할 수 있게 한다.
 */
const API = import.meta.env.VITE_API_URL ?? 'https://api.shop.lkim.me'

interface FarmRow {
  id: string
  name: string
  slug: string
  is_active: boolean
}

interface DummyBody {
  table: string
  op?: string
  select?: string
  filters?: { column: string; op: string; value: unknown }[]
  order?: { column: string; ascending?: boolean }[]
  limit?: number
  single?: string
}

let farmCache: { at: number; rows: FarmRow[] } | null = null

function seoulYmd(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d)
}

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600_000).toISOString()
}

async function previewFarms(): Promise<FarmRow[]> {
  if (farmCache && Date.now() - farmCache.at < 60_000) return farmCache.rows
  const response = await fetch(`${API}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      table: 'farms',
      op: 'select',
      select: 'id,name,slug,is_active',
      order: [{ column: 'name', ascending: true }],
    }),
  })
  const payload = await response.json()
  const rows = ((payload.data ?? []) as FarmRow[]).filter((farm) => farm.is_active)
  farmCache = { at: Date.now(), rows }
  return rows
}

function nest(select: string | undefined, key: string) {
  return Boolean(select && select.includes(`${key}(`))
}

function matchFilters(row: Record<string, unknown>, filters: DummyBody['filters']) {
  if (!filters?.length) return true
  return filters.every((filter) => {
    const value = row[filter.column]
    if (filter.op === 'eq') return value === filter.value
    if (filter.op === 'neq') return value !== filter.value
    if (filter.op === 'in') return Array.isArray(filter.value) && filter.value.includes(value)
    if (filter.op === 'is') return filter.value === null ? value == null : value === filter.value
    if (filter.op === 'like' || filter.op === 'ilike') {
      const pattern = String(filter.value).replace(/%/g, '.*')
      return new RegExp(`^${pattern}$`, filter.op === 'ilike' ? 'i' : '').test(String(value ?? ''))
    }
    return true
  })
}

function sortRows(rows: Record<string, unknown>[], order: DummyBody['order']) {
  if (!order?.length) return rows
  return [...rows].sort((a, b) => {
    for (const rule of order) {
      const av = String(a[rule.column] ?? '')
      const bv = String(b[rule.column] ?? '')
      const cmp = av.localeCompare(bv)
      if (cmp !== 0) return rule.ascending === false ? -cmp : cmp
    }
    return 0
  })
}

function buildForFarms(farms: FarmRow[], select?: string) {
  const orders: Record<string, unknown>[] = []
  const deposits: Record<string, unknown>[] = []
  const logs: Record<string, unknown>[] = []
  const today = seoulYmd()
  const later = seoulYmd(5)

  farms.slice(0, 6).forEach((farm, farmIndex) => {
    const farmJoin = nest(select, 'farms') ? { name: farm.name, slug: farm.slug } : undefined
    const specs = [
      { key: 'pending', status: 'pending_deposit', hours: 1 + farmIndex, name: '김대기' },
      { key: 'paid', status: 'paid', hours: 3 + farmIndex, name: '박출고' },
      { key: 'packing', status: 'packing', hours: 8 + farmIndex, name: '이발급' },
      { key: 'shipping', status: 'shipping', hours: 20 + farmIndex, name: '최배송' },
      { key: 'later', status: 'paid', hours: 5 + farmIndex, name: '한나중' },
    ] as const

    for (const spec of specs) {
      const salt = `${farmIndex.toString(16).padStart(2, '0')}${spec.key}`.replace(/[^a-f0-9]/gi, 'a').padEnd(12, '0').slice(0, 12)
      const id = `00000000-0000-4000-8000-${salt}`
      const created = hoursAgo(spec.hours)
      const amount = 32000 + farmIndex * 1000
      const orderNo = `FADUMMY-${farm.slug.slice(0, 6).toUpperCase()}-${spec.key.toUpperCase()}`
      const paidAt = spec.status === 'pending_deposit' ? null : hoursAgo(spec.hours - 0.5)
      const items = nest(select, 'order_items')
        ? [
            {
              id: `${id.slice(0, 8)}-item`,
              order_id: id,
              product_id: null,
              product_name: `[미리보기] ${farm.name} 상품`,
              unit: '박스',
              unit_price: amount,
              quantity: 1,
              line_amount: amount,
            },
          ]
        : undefined
      const liveShipment =
        spec.status === 'shipping' || spec.status === 'packing'
          ? {
              id: `00000000-0000-4000-8002-${salt}`,
              order_id: id,
              provider: 'kpost',
              status: spec.status === 'shipping' ? 'registered' : 'printed',
              tracking_number: spec.status === 'shipping' ? `6899${String(1000000 + farmIndex)}` : null,
              requested_at: created,
              created_at: created,
              updated_at: created,
              carrier_id: 'kr.epost',
            }
          : null
      const shipments = nest(select, 'shipments') ? (liveShipment ? [liveShipment] : []) : undefined

      orders.push({
        id,
        order_no: orderNo,
        farm_id: farm.id,
        customer_id: null,
        source: 'farm_manual',
        status: spec.status,
        recipient_name: spec.name,
        recipient_phone: '01000001111',
        zonecode: '06236',
        address: '서울 강남구 테헤란로 152',
        address_detail: '미리보기',
        request_memo: '[미리보기 더미]',
        depositor_name: spec.name,
        depositor_phone: '01000001111',
        sender_name: spec.name,
        sender_phone: '01000001111',
        total_amount: amount,
        shipping_fee: 0,
        deposit_due_amount: amount,
        deposit_code: `DUM${farmIndex}${spec.key.slice(0, 2).toUpperCase()}`.slice(0, 6),
        deposit_confirmed_at: paidAt,
        deposit_provider: paidAt ? 'manual' : null,
        paid_at: paidAt,
        requested_ship_date: spec.key === 'later' ? later : spec.status === 'paid' ? today : null,
        created_at: created,
        updated_at: created,
        farms: farmJoin,
        order_items: items,
        shipments,
      })

      if (spec.status !== 'pending_deposit') {
        deposits.push({
          id: `00000000-0000-4000-8001-${salt}`,
          farm_id: farm.id,
          provider: 'manual',
          occurred_at: paidAt,
          amount,
          depositor_name: spec.name,
          match_status: 'matched',
          matched_order_id: id,
          raw_payload: { source: 'admin-preview', match_reason: 'amount_unique' },
        })
      }

      const logBase = {
        farm_id: farm.id,
        order_id: id,
        user_id: null,
        sent_by: null,
        resend_of: null,
        phone: '01000001111',
        tpl_code: 'UA_1234',
        sent: true,
        order_no: orderNo,
        farms: farmJoin ? { name: farm.name } : undefined,
        orders: nest(select, 'orders')
          ? {
              order_no: orderNo,
              paid_at: paidAt,
              deposit_confirmed_at: paidAt,
              completed_at: null,
              deposit_transactions: [],
              shipments: liveShipment ? [liveShipment] : [],
            }
          : undefined,
      }
      if (spec.status !== 'pending_deposit') {
        logs.push({
          ...logBase,
          id: `00000000-0000-4000-8003-${salt}`,
          kind: 'order_done',
          result: 'alimtalk',
          message: `[미리보기] ${farm.name} 주문완료 알림톡`,
          created_at: paidAt ?? created,
          checked_at: paidAt,
          fail_reason: null,
        })
      }
      if (spec.status === 'shipping') {
        logs.push({
          ...logBase,
          id: `00000000-0000-4000-8004-${salt}`,
          kind: 'tracking',
          result: 'alimtalk',
          message: `[미리보기] ${farm.name} 택배번호 안내`,
          created_at: created,
          checked_at: created,
          fail_reason: null,
        })
      }
    }

    deposits.push({
      id: `dep-open-${farm.id.slice(0, 8)}`,
      farm_id: farm.id,
      provider: 'bankda',
      occurred_at: hoursAgo(0.3 + farmIndex),
      amount: 15500 + farmIndex * 500,
      depositor_name: '이름다름',
      match_status: 'unmatched',
      matched_order_id: null,
      raw_payload: { source: 'admin-preview', match_reason: 'no_amount_match' },
    })
  })

  logs.push({
    id: 'log-fail-preview',
    kind: 'signup',
    farm_id: null,
    order_id: null,
    phone: '01000009999',
    tpl_code: 'UA_0000',
    sent: false,
    result: 'failed',
    fail_reason: '미리보기 실패 건',
    message: '[미리보기] 회원가입 알림톡 실패',
    created_at: hoursAgo(2),
    farms: { name: '농가 없음 (회원가입·시험)' },
    orders: null,
    order_no: null,
  })

  return { orders, deposits, logs }
}

export async function selectAdminPreviewDummy(body: DummyBody) {
  if (body.op && body.op !== 'select') return null
  if (!['orders', 'deposit_transactions', 'alimtalk_logs'].includes(body.table)) return null

  const farms = await previewFarms()
  const built = buildForFarms(farms, body.select)
  const source =
    body.table === 'orders' ? built.orders : body.table === 'deposit_transactions' ? built.deposits : built.logs
  let rows = source.filter((row) => matchFilters(row, body.filters))
  rows = sortRows(rows, body.order)
  if (body.limit != null) rows = rows.slice(0, body.limit)
  if (body.single === 'one' || body.single === 'maybe') {
    return { data: rows[0] ?? null, error: null }
  }
  return { data: rows, error: null, count: rows.length }
}
