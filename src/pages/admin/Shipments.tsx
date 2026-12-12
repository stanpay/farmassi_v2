import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPen, History, PenLine } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { OrderItem } from '../../components/shared/OrderItem'
import { OrderStatusSelect } from '../../components/shared/OrderStatusSelect'
import { ParcelExcelExport } from '../../components/shared/ParcelExcelExport'
import { mergePauseFarms, ShippingPausePanel } from '../../components/shared/ShippingPausePanel'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { adminNavItems } from '../../config/adminNav'
import { groupOrdersByFarm, toOrderListModel, unwrapFarm, type OrderRow } from '../../lib/orders'
import { CARRIER_NAME } from '../../lib/carriers'
import { formatDateTime } from '../../lib/format'
import { formatSeconds } from '../../lib/timeFormat'
import type { ParcelFarm } from '../../lib/parcelExcel'
import { supabase } from '../../lib/supabase'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'
import { pauseCovering, pauseMessage, todayInSeoul, type PauseRange } from '../../lib/deliveryEstimate'
import type { Shipment } from '../../types/models'
import { AlimtalkSendDialog } from './AlimtalkSendDialog'
import type { RecentOrder } from './OrderNoCombobox'
import { RegisterTrackingDialog } from './RegisterTrackingDialog'

const ORDER_SELECT =
  '*, order_items(*, product:products(parcel_weight_kg, parcel_volume_cm, parcel_content_code, parcel_delivery_type)), farms(name, slug, carrier_id, phone, mobile_phone, address, address_detail, address_zonecode), shipments(*)'

/** 주문에 딸려 온 농가 정보 (ORDER_SELECT). 엑셀 양식과 보내는 분 칸에 쓴다. */
function parcelFarm(order: OrderRow): ParcelFarm {
  return unwrapFarm(order.farms) as unknown as ParcelFarm
}

/** 주문의 살아 있는 송장 (취소 제외, 최근 것). */
function liveShipment(order: OrderRow): Shipment | null {
  const list = (order.shipments ?? []).filter((s) => s.status !== 'cancelled')
  return list.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null
}

/** 직접 등록한 송장의 추적 상태 한 줄. */
function TrackingLine({ shipment }: { shipment: Shipment | null }) {
  if (!shipment?.tracking_number) return null
  const carrier = (shipment.carrier_id && CARRIER_NAME[shipment.carrier_id]) || shipment.provider
  const via = shipment.started_via === 'webhook' ? '웹훅' : shipment.started_via === 'poll' ? '조회' : '등록 직후 조회'
  const state = shipment.started_at
    ? `접수 확인 ${formatDateTime(shipment.started_at)} (${via}) · 배송시작 알림톡 처리`
    : shipment.tracker_error
      ? `조회 오류: ${shipment.tracker_error}`
      : shipment.status === 'registered'
        ? '택배사 접수 대기 (접수되면 배송중 + 배송시작 알림톡)'
        : ''
  const webhook =
    shipment.started_at || shipment.status !== 'registered'
      ? ''
      : shipment.tracker_webhook_expires_at && new Date(shipment.tracker_webhook_expires_at) > new Date()
        ? `웹훅 대기 중 (만료 ${formatDateTime(shipment.tracker_webhook_expires_at)}, 자동 연장)` +
          (shipment.tracker_webhook_last_at ? ` · 마지막 웹훅 수신 ${formatSeconds(shipment.tracker_webhook_last_at)}` : '')
        : shipment.tracker_webhook_error
          ? `웹훅 등록 실패: ${shipment.tracker_webhook_error} (조회로 대신 확인)`
          : '웹훅 없음 (10분마다 조회)'
  const last = shipment.tracker_status_name || shipment.tracker_description
  return (
    <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs">
      <p className="font-medium">
        {carrier} {shipment.tracking_number}
      </p>
      {shipment.tracker_first_event_at && (
        <p className="text-muted">
          배송시작 {formatSeconds(shipment.tracker_first_event_at)}
          {shipment.tracker_first_event_name ? ` (${shipment.tracker_first_event_name})` : ''}
        </p>
      )}
      {last && (
        <p className="text-muted">
          최근: {last}
          {shipment.tracker_event_at ? ` (${formatDateTime(shipment.tracker_event_at)})` : ''}
        </p>
      )}
      {state && <p className={shipment.tracker_error ? 'text-red-600' : 'text-muted'}>{state}</p>}
      {webhook && <p className={shipment.tracker_webhook_error ? 'text-amber-700' : 'text-muted'}>{webhook}</p>}
    </div>
  )
}

/** 고른 출고일이 아직 오지 않았으면 대기. 고르지 않았으면 지금 것이다. */
function isLater(order: OrderRow, today: string): boolean {
  return Boolean(order.requested_ship_date && order.requested_ship_date > today)
}

function toPickable(order: OrderRow): RecentOrder {
  return {
    id: order.id,
    order_no: order.order_no,
    status: order.status,
    created_at: order.created_at,
    sender_name: order.sender_name ?? null,
    recipient_name: order.recipient_name ?? null,
    depositor_name: order.depositor_name ?? null,
    farms: { name: unwrapFarm(order.farms).name },
  }
}

export function AdminShipments() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [pauses, setPauses] = useState<Record<string, PauseRange[]>>({})
  const deliveryPlan = useOrderDeliveryPlan()
  /**
   * all = now(지금 접수할 것) + later(손님이 출고일을 뒤로 미룬 것).
   * 둘을 같이 보더라도 엑셀에는 now 만 넣는다 — 미룬 주문이 일찍 나가면 안 된다.
   */
  const [tab, setTab] = useState<'all' | 'now' | 'later' | 'shipping'>('all')
  const [registering, setRegistering] = useState(false)
  // 배송중 탭의 '알림톡 재전송' 대상 주문
  const [resendOrderId, setResendOrderId] = useState<string | null>(null)

  async function loadOrders() {
    const { data } = await supabase
      .from('orders')
      .select(ORDER_SELECT)
      .in('status', ['paid', 'packing', 'shipping'])
      .order('created_at', { ascending: false })
    setOrders((data as OrderRow[]) ?? [])
  }

  // 농가별 정지 구간. 관리자와 농가가 각각 걸 수 있어 행이 여러 개다.
  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('shipping_pauses').select('farm_id, start_date, end_date, reason')
        .gte('end_date', todayInSeoul())
      const byFarm: Record<string, PauseRange[]> = {}
      for (const row of (data ?? []) as any[]) {
        (byFarm[row.farm_id] ??= []).push(row)
      }
      setPauses(byFarm)
    })()
  }, [])

  useEffect(() => {
    void loadOrders()
  }, [])

  const today = todayInSeoul()
  const [nowOrders, laterOrders, shippingOrders] = useMemo(() => {
    const now: OrderRow[] = []
    const later: OrderRow[] = []
    const shipping: OrderRow[] = []
    for (const order of orders) {
      if (order.status === 'shipping') {
        shipping.push(order)
        continue
      }
      if (isLater(order, today)) later.push(order)
      else now.push(order)
    }
    return [now, later, shipping]
  }, [orders, today])
  // 직접 등록할 수 있는 주문 (최신순). 배송중은 번호 정정용.
  const pickable = useMemo(
    () => [...orders].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(toPickable),
    [orders],
  )

  const groups = useMemo(
    () => {
      if (tab === 'shipping') return []
      if (tab === 'all') return groupOrdersByFarm([...nowOrders, ...laterOrders])
      return groupOrdersByFarm(tab === 'now' ? nowOrders : laterOrders)
    },
    [nowOrders, laterOrders, tab],
  )
  const pauseFarms = useMemo(
    () => mergePauseFarms(groups.map((group) => ({ id: group.farmId, name: group.name }))),
    [groups],
  )

  return (
    <AppShell navItems={adminNavItems} roleLabel="관리자" settingsPath="/admin/none">
      <Header
        title="송장"
        subtitle="농가별 택배사 접수 엑셀"
        rightElement={
          <div className="flex items-center gap-1.5">
            <Link to="/admin/shipping-manual">
              <Button size="sm" variant="outline">
                <PenLine className="h-4 w-4" />
                직접작성
              </Button>
            </Link>
            <Link to="/admin/shipping-history">
              <Button size="sm" variant="outline">
                <History className="h-4 w-4" />
                배송이력 관리
              </Button>
            </Link>
          </div>
        }
      />
      <div className="px-4 py-4 md:px-6 max-w-5xl mx-auto space-y-4">
        <div className="space-y-2">
          {([
            [
              ['all', '전체', nowOrders.length + laterOrders.length],
              ['now', '송장 접수', nowOrders.length],
              ['later', '송장 접수 대기', laterOrders.length],
            ],
            [['shipping', '배송중', shippingOrders.length]],
          ] as const).map((row, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              {row.map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                    tab === id
                      ? 'bg-primary text-white'
                      : 'border border-gray-200 bg-white text-muted hover:bg-gray-50'
                  }`}
                >
                  {label} ({count})
                </button>
              ))}
              {index === 0 && (
                <Button size="sm" className="ml-auto" onClick={() => setRegistering(true)}>
                  <ClipboardPen className="h-4 w-4" />
                  직접 등록
                </Button>
              )}
            </div>
          ))}
        </div>
        {tab === 'all' && laterOrders.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            손님이 출고일을 뒤로 미룬 주문 {laterOrders.length}건이 함께 보입니다. 이 주문은 엑셀에 넣지 않습니다.
          </p>
        )}
        {tab === 'later' && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            손님이 출고일을 뒤로 미뤄 둔 주문입니다. 그날이 되면 &apos;송장 접수&apos; 로 넘어옵니다.
          </p>
        )}
        {tab === 'shipping' && (
          <p className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-muted">
            택배사 접수가 확인돼 배송시작 알림톡이 나간 주문입니다. 알림톡을 다시 보내려면 &apos;알림톡 재전송&apos;을 누르세요.
          </p>
        )}
        {tab !== 'shipping' && <ShippingPausePanel farmSelect farms={pauseFarms} />}
        {groups.map((group) => (
          <div key={group.farmId} className="space-y-3">
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{group.name}</h3>
                <p className="text-sm text-muted">
                  출고 대기 {group.orders.length}건 · {CARRIER_NAME[parcelFarm(group.orders[0]).carrier_id]}
                </p>
              </div>
              <ParcelExcelExport
                orders={tab === 'all' ? group.orders.filter((order) => !isLater(order, today)) : group.orders}
                farm={parcelFarm(group.orders[0])}
                onUpdated={() => void loadOrders()}
                pausedReason={(() => {
                  // 정지 기간에는 송장을 만들지 않는다. 송장 자동화가 없으므로
                  // 엑셀만 안 뽑으면 그 기간 출고가 멈춘다.
                  const hit = pauseCovering(pauses[group.farmId] ?? [], todayInSeoul())
                  return hit ? `${pauseMessage(hit)} · 송장을 만들지 않습니다` : null
                })()}
              />
            </Card>
            {group.orders.map((order) => (
              <OrderItem
                key={order.id}
                order={{ ...toOrderListModel(order), deliveryPlan: deliveryPlan(order) }}
                extra={
                  <>
                    <TrackingLine shipment={liveShipment(order)} />
                    <div className="mt-3">
                      <OrderStatusSelect orderId={order.id} status={order.status} onChanged={loadOrders} />
                    </div>
                  </>
                }
              />
            ))}
          </div>
        ))}
        {tab === 'shipping' &&
          [...shippingOrders]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((order) => (
              <OrderItem
                key={order.id}
                order={{ ...toOrderListModel(order), deliveryPlan: deliveryPlan(order) }}
                extra={
                  <>
                    <TrackingLine shipment={liveShipment(order)} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <OrderStatusSelect orderId={order.id} status={order.status} onChanged={loadOrders} />
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setResendOrderId(order.id)}>
                        알림톡 재전송
                      </Button>
                    </div>
                  </>
                }
              />
            ))}
        {tab === 'shipping' && shippingOrders.length === 0 && (
          <p className="text-center text-muted py-8">배송중인 주문이 없습니다</p>
        )}
        {tab !== 'shipping' && groups.length === 0 && (
          <p className="text-center text-muted py-8">출고 대기 주문이 없습니다</p>
        )}
      </div>
      <RegisterTrackingDialog
        open={registering}
        orders={pickable}
        onClose={() => setRegistering(false)}
        onSaved={() => void loadOrders()}
      />
      <AlimtalkSendDialog
        open={resendOrderId !== null}
        logId={null}
        initialKind="tracking"
        initialOrderId={resendOrderId ?? undefined}
        onClose={() => setResendOrderId(null)}
        onSent={() => void loadOrders()}
      />
    </AppShell>
  )
}
