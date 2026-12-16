import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPen, FileSpreadsheet, History, PenLine } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { FarmFilterChips } from '../../components/shared/FarmFilterChips'
import { OrderItem } from '../../components/shared/OrderItem'
import { OrderStatusSelect } from '../../components/shared/OrderStatusSelect'
import { ParcelExcelExport } from '../../components/shared/ParcelExcelExport'
import { TrackingLines, isLaterShipOrder, isPaidDueToday } from '../../components/shared/TrackingLine'
import { mergePauseFarms, ShippingPausePanel } from '../../components/shared/ShippingPausePanel'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { groupOrdersByFarm, toOrderListModel, unwrapFarm, type OrderRow } from '../../lib/orders'
import { adminNavWithFarmFilter, farmFilterChips, matchesFarmFilter, useAdminFarmFilter } from '../../lib/useAdminFarmFilter'
import { CARRIER_NAME } from '../../lib/carriers'
import type { ParcelFarm } from '../../lib/parcelExcel'
import { supabase } from '../../lib/supabase'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'
import { pauseCovering, pauseMessage, todayInSeoul, type PauseRange } from '../../lib/deliveryEstimate'
import { AlimtalkSendDialog } from './AlimtalkSendDialog'
import type { RecentOrder } from './OrderNoCombobox'
import { BulkRegisterTrackingDialog } from './BulkRegisterTrackingDialog'
import { RegisterTrackingDialog } from './RegisterTrackingDialog'

const ORDER_SELECT =
  '*, order_items(*, product:products(parcel_weight_kg, parcel_volume_cm, parcel_content_code, parcel_delivery_type)), farms(name, slug, carrier_id, phone, mobile_phone, address, address_detail, address_zonecode), shipments(*, shipment_items(order_item_id, quantity))'

/** 주문에 딸려 온 농가 정보 (ORDER_SELECT). 엑셀 양식과 보내는 분 칸에 쓴다. */
function parcelFarm(order: OrderRow): ParcelFarm {
  return unwrapFarm(order.farms) as unknown as ParcelFarm
}

function toPickable(order: OrderRow): RecentOrder {
  const farm = parcelFarm(order)
  return {
    id: order.id,
    order_no: order.order_no,
    status: order.status,
    created_at: order.created_at,
    sender_name: order.sender_name ?? null,
    recipient_name: order.recipient_name ?? null,
    depositor_name: order.depositor_name ?? null,
    farms: { name: farm.name, carrier_id: farm.carrier_id },
    order_items: order.order_items,
    shipments: order.shipments,
  }
}

export function AdminShipments() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [pauses, setPauses] = useState<Record<string, PauseRange[]>>({})
  const { farmId, setFarmId, catalog } = useAdminFarmFilter()
  const deliveryPlan = useOrderDeliveryPlan()
  /**
   * all = now(송장 접수) + later(송장 접수 대기) + packing(송장 발급 완료).
   * 엑셀에는 접수·대기(paid)만 넣고 발급 완료는 제외한다.
   */
  const [tab, setTab] = useState<'all' | 'packing' | 'now' | 'later' | 'shipping'>('now')
  const [registering, setRegistering] = useState(false)
  const [bulkRegistering, setBulkRegistering] = useState(false)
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
  const scopedOrders = useMemo(
    () => orders.filter((order) => matchesFarmFilter(farmId, order.farm_id)),
    [farmId, orders],
  )
  const packingOrders = useMemo(
    () => scopedOrders.filter((order) => order.status === 'packing'),
    [scopedOrders],
  )
  const allOutbound = useMemo(
    () => scopedOrders.filter((order) => order.status === 'paid' || order.status === 'packing'),
    [scopedOrders],
  )
  const [nowOrders, laterOrders, shippingOrders] = useMemo(() => {
    const now: OrderRow[] = []
    const later: OrderRow[] = []
    const shipping: OrderRow[] = []
    for (const order of scopedOrders) {
      if (order.status === 'shipping') {
        shipping.push(order)
        continue
      }
      const plan = deliveryPlan(order)
      if (isLaterShipOrder(order, today, plan)) later.push(order)
      else if (isPaidDueToday(order, today, plan)) now.push(order)
    }
    return [now, later, shipping]
  }, [scopedOrders, today, deliveryPlan])
  const nowQueueAll = useMemo(
    () =>
      orders.filter((order) => {
        if (order.status === 'shipping') return false
        const plan = deliveryPlan(order)
        return !isLaterShipOrder(order, today, plan) && isPaidDueToday(order, today, plan)
      }),
    [orders, today, deliveryPlan],
  )
  const farms = useMemo(
    () => farmFilterChips(catalog, nowQueueAll.map((order) => order.farm_id)),
    [catalog, nowQueueAll],
  )
  // 직접 등록할 수 있는 주문 (최신순). 배송중은 번호 정정용.
  const pickable = useMemo(
    () => [...scopedOrders].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(toPickable),
    [scopedOrders],
  )

  const groups = useMemo(
    () => {
      if (tab === 'shipping') return []
      if (tab === 'all') return groupOrdersByFarm(allOutbound)
      if (tab === 'packing') return groupOrdersByFarm(packingOrders)
      return groupOrdersByFarm(tab === 'now' ? nowOrders : laterOrders)
    },
    [allOutbound, nowOrders, laterOrders, packingOrders, tab],
  )
  const pauseFarms = useMemo(() => {
    if (farmId !== 'all' && farmId !== 'none') {
      const name = catalog.find((farm) => farm.id === farmId)?.name
      return mergePauseFarms([{ id: farmId, name: name ?? '농가' }])
    }
    return mergePauseFarms(groups.map((group) => ({ id: group.farmId, name: group.name })))
  }, [catalog, farmId, groups])

  return (
    <AppShell navItems={adminNavWithFarmFilter(farmId)} roleLabel="관리자" settingsPath="/admin/none">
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
        <FarmFilterChips farms={farms} selectedId={farmId} onSelect={setFarmId} allCount={nowQueueAll.length} />
        <div className="space-y-2">
          {([
            [
              ['all', '전체', allOutbound.length],
              ['packing', '송장 발급 완료', packingOrders.length],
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
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setBulkRegistering(true)}>
                    <FileSpreadsheet className="h-4 w-4" />
                    엑셀 등록
                  </Button>
                  <Button size="sm" onClick={() => setRegistering(true)}>
                    <ClipboardPen className="h-4 w-4" />
                    직접 등록
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        {tab === 'all' && packingOrders.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            송장 발급 완료 {packingOrders.length}건이 함께 보입니다. 이 주문은 엑셀에 넣지 않습니다.
          </p>
        )}
        {tab === 'later' && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            출고일이 모레부터인 주문입니다(지정·가장 빠른 날). 출고일이 내일이 되면 &apos;송장 접수&apos; 로 넘어옵니다.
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
                orders={
                  tab === 'all'
                    ? group.orders.filter((order) => order.status === 'paid')
                    : tab === 'packing'
                      ? group.orders.filter((order) => !isLaterShipOrder(order, today, deliveryPlan(order)))
                      : group.orders
                }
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
                    <TrackingLines order={order} />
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
                    <TrackingLines order={order} />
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
          <p className="text-center text-muted py-8">
            {farmId === 'all' ? '배송중인 주문이 없습니다' : '이 농가의 배송중인 주문이 없습니다'}
          </p>
        )}
        {tab !== 'shipping' && groups.length === 0 && (
          <p className="text-center text-muted py-8">
            {farmId === 'all' ? '출고 대기 주문이 없습니다' : '이 농가의 출고 대기 주문이 없습니다'}
          </p>
        )}
      </div>
      <RegisterTrackingDialog
        open={registering}
        orders={pickable}
        defaultCarrierId={
          farmId !== 'all' && farmId !== 'none'
            ? (() => {
                const hit = scopedOrders.find((order) => order.farm_id === farmId)
                return hit ? parcelFarm(hit).carrier_id : undefined
              })()
            : undefined
        }
        onClose={() => setRegistering(false)}
        onSaved={() => void loadOrders()}
      />
      <BulkRegisterTrackingDialog
        open={bulkRegistering}
        orders={scopedOrders}
        defaultCarrierId={
          farmId !== 'all' && farmId !== 'none'
            ? (() => {
                const hit = scopedOrders.find((order) => order.farm_id === farmId)
                return hit ? parcelFarm(hit).carrier_id || 'kr.cjlogistics' : 'kr.cjlogistics'
              })()
            : 'kr.cjlogistics'
        }
        onClose={() => setBulkRegistering(false)}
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
