import { CARRIER_NAME } from '../../lib/carriers'
import { addDaysYmd } from '../../lib/deliveryEstimate'
import { formatDateTime } from '../../lib/format'
import { formatSeconds } from '../../lib/timeFormat'
import type { Shipment } from '../../types/models'
import type { OrderRow } from '../../lib/orders'
import { liveShipments, shipmentItemsLabel } from '../../lib/shipments'

/** 주문의 살아 있는 송장 중 최근 것 하나. 송장이 여럿일 수 있으니 표시는 TrackingLines 를 쓴다. */
export function liveShipment(order: OrderRow): Shipment | null {
  const list = (order.shipments ?? []).filter((s) => s.status !== 'cancelled')
  return list.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null
}

type ShipPlan = { shipDate: string } | null | false | undefined

/** 송장 접수 기준일: 출고일(발송일)이 내일까지면 접수, 모레부터면 대기. */
function shipDueBy(today: string): string {
  return addDaysYmd(today, 1)
}

/**
 * 송장 접수 대기: 출고일(발송일)이 모레부터인 주문.
 * 손님이 고른 날이든, 지정 안 함의 계산된 가장 빠른 날이든 모레 이후면 대기.
 */
export function isLaterShipOrder(order: OrderRow, today: string, plan?: ShipPlan): boolean {
  const dueBy = shipDueBy(today)
  if (order.requested_ship_date && order.requested_ship_date > dueBy) return true
  return Boolean(plan && plan.shipDate > dueBy)
}

/**
 * 송장 접수 탭: 입금완료이고, 출고일(발송일)이 내일까지인 주문.
 * 고르지 않았으면 계산한 가장 빠른 출고일이 내일 이전·내일인 것만.
 */
export function isPaidDueToday(
  order: OrderRow,
  today: string,
  plan: ShipPlan,
): boolean {
  if (order.status !== 'paid') return false
  if (isLaterShipOrder(order, today, plan)) return false
  if (!plan) return true
  return plan.shipDate <= shipDueBy(today)
}

/** 주문의 송장 전부 (다중 송장). 송장마다 담긴 상품과 추적 상태를 한 칸씩. */
export function TrackingLines({ order }: { order: OrderRow }) {
  const shipments = liveShipments(order).filter((s) => s.tracking_number)
  if (shipments.length === 0) return null
  return (
    <>
      {shipments.map((shipment, index) => (
        <TrackingLine
          key={shipment.id}
          shipment={shipment}
          label={shipments.length > 1 ? `송장 ${index + 1}/${shipments.length}` : undefined}
          items={shipmentItemsLabel(order, shipment)}
        />
      ))}
    </>
  )
}

/** 직접 등록한 송장 1건의 추적 상태. */
export function TrackingLine({
  shipment,
  label,
  items,
}: {
  shipment: Shipment | null
  /** 송장이 여럿일 때 '송장 1/2' */
  label?: string
  /** 이 송장에 담긴 상품 요약 */
  items?: string
}) {
  if (!shipment?.tracking_number) return null
  const carrier = (shipment.carrier_id && CARRIER_NAME[shipment.carrier_id]) || shipment.provider
  const via = shipment.started_via === 'webhook' ? '웹훅' : shipment.started_via === 'poll' ? '조회' : '등록 직후 조회'
  const state = shipment.delivered_at
    ? `배달완료 ${formatDateTime(shipment.delivered_at)} · 배송완료 알림톡 처리`
    : shipment.started_at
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
        {label && <span className="mr-1.5 text-primary">{label}</span>}
        {carrier} {shipment.tracking_number}
      </p>
      {items && <p className="text-gray-700">담긴 상품: {items}</p>}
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
