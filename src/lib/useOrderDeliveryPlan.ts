import { useCallback, useEffect, useState } from 'react'
import { orderDeliveryPlan, type FarmSchedule } from './orderDeliveryPlan'
import type { Order } from '../types/models'
import { supabase } from './supabase'

type PlanOrder = Pick<Order, 'farm_id' | 'status' | 'created_at' | 'paid_at' | 'requested_ship_date'>

/**
 * 주문 → 출고일·도착 예정일.
 *
 * 농가별 배송 요일·정지 기간과 공휴일을 한 번 읽는다. 지난 주문도 세므로 지난 것까지 읽는다.
 * 하나라도 못 읽으면 틀린 날짜가 나오므로, 그때는 계산한 날짜를 주지 않는다(null).
 */
export function useOrderDeliveryPlan() {
  const [data, setData] = useState<{ schedules: Map<string, FarmSchedule>; holidays: Set<string> } | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [farmRes, pauseRes, holidayRes] = await Promise.all([
        supabase.from('farms').select('id, delivery_days'),
        supabase.from('shipping_pauses').select('farm_id, start_date, end_date'),
        supabase.from('holidays').select('holiday_date'),
      ])
      if (!alive || farmRes.error || pauseRes.error || holidayRes.error) return
      const schedules = new Map<string, FarmSchedule>()
      for (const farm of (farmRes.data ?? []) as { id: string; delivery_days: number[] | null }[]) {
        schedules.set(farm.id, { days: farm.delivery_days ?? [], pauses: [] })
      }
      for (const pause of (pauseRes.data ?? []) as { farm_id: string; start_date: string; end_date: string }[]) {
        schedules.get(pause.farm_id)?.pauses.push(pause)
      }
      const holidays = new Set(((holidayRes.data ?? []) as { holiday_date: string }[]).map((row) => row.holiday_date))
      setData({ schedules, holidays })
    })()
    return () => { alive = false }
  }, [])

  return useCallback(
    (order: PlanOrder) => data && orderDeliveryPlan(order, data.schedules.get(order.farm_id), data.holidays),
    [data],
  )
}
