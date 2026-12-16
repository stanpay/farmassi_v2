import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPen, FileSpreadsheet, History, PenLine } from 'lucide-react'
import { Header } from '../../components/layout/Header'
import { ParcelExcelExport } from '../../components/shared/ParcelExcelExport'
import { OrderItem } from '../../components/shared/OrderItem'
import { OrderStatusSelect } from '../../components/shared/OrderStatusSelect'
import { ShippingPausePanel } from '../../components/shared/ShippingPausePanel'
import { TrackingLines, isLaterShipOrder, isPaidDueToday } from '../../components/shared/TrackingLine'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DemoFeatureInquiryBanner } from '../../components/demo/DemoFeatureInquiryBanner'
import { CARRIER_NAME, DEFAULT_CARRIER_ID } from '../../lib/carriers'
import { loadDemoFarmOrders } from '../../lib/demoFarmOrders'
import { isOrderCreateDemoMode } from '../../lib/demoOrderCreate'
import { useFarmWorkspace } from '../../lib/farmWorkspace'
import { toOrderListModel, unwrapFarm, type OrderRow } from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'
import { pauseCovering, pauseMessage, todayInSeoul, type PauseRange } from '../../lib/deliveryEstimate'
import { AdminShippingManual } from '../admin/ShippingManual'
import { AlimtalkSendDialog } from '../admin/AlimtalkSendDialog'
import type { RecentOrder } from '../admin/OrderNoCombobox'
import { BulkRegisterTrackingDialog } from '../admin/BulkRegisterTrackingDialog'
import { RegisterTrackingDialog } from '../admin/RegisterTrackingDialog'

const ORDER_SELECT =
  '*, order_items(*, product:products(parcel_weight_kg, parcel_volume_cm, parcel_content_code, parcel_delivery_type)), farms(name, slug), shipments(*, shipment_items(order_item_id, quantity))'

const SHIPMENT_STATUSES = new Set(['paid', 'packing', 'shipping'])

function shipmentDemoOrders(farmId: string) {
  return loadDemoFarmOrders(farmId).filter((row) => SHIPMENT_STATUSES.has(row.status))
}

function toPickable(order: OrderRow, carrierId?: string | null): RecentOrder {
  return {
    id: order.id,
    order_no: order.order_no,
    status: order.status,
    created_at: order.created_at,
    sender_name: order.sender_name ?? null,
    recipient_name: order.recipient_name ?? null,
    depositor_name: order.depositor_name ?? null,
    farms: { name: unwrapFarm(order.farms).name, carrier_id: carrierId },
    order_items: order.order_items,
    shipments: order.shipments,
  }
}

export function FarmShippingManual() {
  const { basePath } = useFarmWorkspace()
  return <AdminShippingManual embedded backTo={`${basePath}/delivery`} />
}

export function FarmDelivery() {
  const { farm, basePath } = useFarmWorkspace()
  const demoMode = isOrderCreateDemoMode()
  const deliveryPlan = useOrderDeliveryPlan()
  const [dbOrders, setDbOrders] = useState<OrderRow[]>([])
  const [demoOrders, setDemoOrders] = useState<OrderRow[]>(() => shipmentDemoOrders(farm.id))
  const [pauses, setPauses] = useState<PauseRange[]>([])
  /**
   * all = now(송장 접수) + later(송장 접수 대기) + packing(송장 발급 완료).
   * 엑셀에는 접수·대기(paid)만 넣고 발급 완료는 제외한다.
   */
  const [tab, setTab] = useState<'all' | 'packing' | 'now' | 'later' | 'shipping'>('now')
  const [registering, setRegistering] = useState(false)
  const [bulkRegistering, setBulkRegistering] = useState(false)
  const [resendOrderId, setResendOrderId] = useState<string | null>(null)

  async function loadOrders() {
    setDemoOrders(shipmentDemoOrders(farm.id))
    if (demoMode) {
      setDbOrders([])
      return
    }
    const { data } = await supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('farm_id', farm.id)
      .in('status', ['paid', 'packing', 'shipping'])
      .order('created_at', { ascending: false })
    setDbOrders((data as OrderRow[]) ?? [])
  }

  useEffect(() => {
    if (demoMode) {
      setPauses([])
      return
    }
    void (async () => {
      const { data } = await supabase
        .from('shipping_pauses').select('start_date, end_date, reason')
        .eq('farm_id', farm.id)
        .gte('end_date', todayInSeoul())
      setPauses((data as PauseRange[]) ?? [])
    })()
  }, [farm.id, demoMode])

  useEffect(() => {
    void loadOrders()
  }, [farm.id, demoMode])

  const orders = useMemo(() => {
    const dbIds = new Set(dbOrders.map((row) => row.id))
    return [...demoOrders.filter((row) => !dbIds.has(row.id)), ...dbOrders]
  }, [demoOrders, dbOrders])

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
      const plan = deliveryPlan(order)
      if (isLaterShipOrder(order, today, plan)) later.push(order)
      else if (isPaidDueToday(order, today, plan)) now.push(order)
    }
    return [now, later, shipping]
  }, [orders, today, deliveryPlan])

  const pickable = useMemo(
    () =>
      [...orders]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((order) => toPickable(order, farm.carrier_id)),
    [orders, farm.carrier_id],
  )

  const packingOrders = useMemo(
    () => orders.filter((order) => order.status === 'packing'),
    [orders],
  )
  const allOutbound = useMemo(
    () => orders.filter((order) => order.status === 'paid' || order.status === 'packing'),
    [orders],
  )
  const visible =
    tab === 'all' ? allOutbound
    : tab === 'packing' ? packingOrders
    : tab === 'now' ? nowOrders
    : tab === 'later' ? laterOrders
    : []
  const excelOrders =
    tab === 'shipping' ? []
    : tab === 'all'
      ? visible.filter((order) => order.status === 'paid')
    : tab === 'packing'
      ? visible.filter((order) => !isLaterShipOrder(order, today, deliveryPlan(order)))
    : visible
  const pausedReason = (() => {
    const hit = pauseCovering(pauses, todayInSeoul())
    return hit ? `${pauseMessage(hit)} · 송장을 만들지 않습니다` : null
  })()

  function orderCard(order: OrderRow, shippingTab: boolean) {
    return (
      <OrderItem
        key={order.id}
        order={{ ...toOrderListModel(order), deliveryPlan: deliveryPlan(order) }}
        extra={
          <>
            <TrackingLines order={order} />
            <div className={`mt-3${shippingTab ? ' flex flex-wrap items-center justify-between gap-2' : ''}`}>
              <div>
                <OrderStatusSelect
                  orderId={order.id}
                  status={order.status}
                  farmId={farm.id}
                  onChanged={() => void loadOrders()}
                />
              </div>
              {shippingTab && (
                <Button size="sm" variant="outline" onClick={() => setResendOrderId(order.id)}>
                  알림톡 재전송
                </Button>
              )}
            </div>
          </>
        }
      />
    )
  }

  return (
    <>
      <Header
        title="송장"
        subtitle={`${CARRIER_NAME[farm.carrier_id] ?? CARRIER_NAME[DEFAULT_CARRIER_ID]} 접수 엑셀`}
        rightElement={
          <div className="flex items-center gap-1.5">
            <Link to={`${basePath}/delivery/manual`}>
              <Button size="sm" variant="outline">
                <PenLine className="h-4 w-4" />
                직접작성
              </Button>
            </Link>
            <Link to={`${basePath}/delivery/history`}>
              <Button size="sm" variant="outline">
                <History className="h-4 w-4" />
                배송이력 관리
              </Button>
            </Link>
          </div>
        }
      />
      <div className="px-4 py-4 md:px-6 max-w-5xl mx-auto space-y-4">
        {demoMode ? <DemoFeatureInquiryBanner /> : null}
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
        {tab !== 'shipping' && !demoMode ? (
          <ShippingPausePanel farmName={farm.name} farms={[{ id: farm.id, name: farm.name }]} />
        ) : null}
        {tab !== 'shipping' && (
          <div className="space-y-3">
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{farm.name}</h3>
                <p className="text-sm text-muted">출고 대기 {visible.length}건</p>
              </div>
              <ParcelExcelExport
                orders={excelOrders}
                farm={farm}
                onUpdated={() => void loadOrders()}
                pausedReason={pausedReason}
              />
            </Card>
            {visible.map((order) => orderCard(order, false))}
          </div>
        )}
        {tab === 'shipping' &&
          [...shippingOrders]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((order) => orderCard(order, true))}
        {tab === 'shipping' && shippingOrders.length === 0 && (
          <p className="text-center text-muted py-8">배송중인 주문이 없습니다</p>
        )}
        {tab !== 'shipping' && visible.length === 0 && (
          <p className="text-center text-muted py-8">출고 대기 주문이 없습니다</p>
        )}
      </div>
      <RegisterTrackingDialog
        open={registering}
        orders={pickable}
        defaultCarrierId={farm.carrier_id}
        onClose={() => setRegistering(false)}
        onSaved={() => void loadOrders()}
      />
      <BulkRegisterTrackingDialog
        open={bulkRegistering}
        orders={orders}
        defaultCarrierId={farm.carrier_id || 'kr.cjlogistics'}
        onClose={() => setBulkRegistering(false)}
        onSaved={() => void loadOrders()}
      />
      <AlimtalkSendDialog
        open={resendOrderId !== null}
        logId={null}
        initialKind="tracking"
        initialOrderId={resendOrderId ?? undefined}
        farmId={farm.id}
        onClose={() => setResendOrderId(null)}
        onSent={() => void loadOrders()}
      />
    </>
  )
}
