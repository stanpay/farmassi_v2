import { arrivalDate, isAfterCutoff, shipDate, type PauseRange } from './deliveryEstimate'
import type { OrderRow } from './orders'

export interface FarmSchedule {
  days: number[]
  pauses: PauseRange[]
}

/**
 * 주문의 출고일·도착 예정일.
 *
 * 고른 출고일이 있으면 그 날, 없으면 가장 이른 출고일이다. 이른 출고일은 주문완료
 * 알림톡과 같은 기준(입금이 확인된 시각)으로 세어, 손님이 받은 안내와 어긋나지 않게 한다.
 * 아직 입금 전이면 지금 입금된다고 보고 센다. 취소된 주문은 나갈 일이 없어 null.
 */
export function orderDeliveryPlan(
  order: Pick<OrderRow, 'status' | 'created_at' | 'paid_at' | 'requested_ship_date'>,
  schedule: FarmSchedule | undefined,
  holidays: Set<string>,
) {
  if (order.status === 'cancelled') return null
  const chosen = order.requested_ship_date
  if (chosen) return { shipDate: chosen, arrivalDate: arrivalDate(chosen, holidays), chosen: true }
  if (!schedule) return null

  const base = order.paid_at
    ? new Date(order.paid_at)
    : order.status === 'pending_deposit' ? new Date() : new Date(order.created_at)
  const from = base.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
  const ship = shipDate(schedule.days, schedule.pauses, from, holidays, isAfterCutoff(base))
  return ship ? { shipDate: ship, arrivalDate: arrivalDate(ship, holidays), chosen: false } : null
}
