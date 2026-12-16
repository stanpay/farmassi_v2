import type { OrderItem, Shipment } from '../types/models'
import type { OrderRow } from './orders'

/**
 * 한 주문의 송장들 (다중 송장). 송장마다 담긴 주문 상품·수량은 shipment_items 에 있다.
 * 화면 쿼리는 shipments(*, shipment_items(order_item_id, quantity)) 로 같이 가져온다.
 */

/** 살아 있는(취소 아닌) 송장 전부, 등록순. */
export function liveShipments(order: Pick<OrderRow, 'shipments'>): Shipment[] {
  return (order.shipments ?? [])
    .filter((s) => s.status !== 'cancelled')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** 그 송장에 담긴 상품 요약. '밤고구마 10kg ×2, 햇양파 10kg ×1' */
export function shipmentItemsLabel(order: Pick<OrderRow, 'order_items'>, shipment: Shipment): string {
  const byId = new Map((order.order_items ?? []).map((item) => [item.id, item]))
  return [...(shipment.shipment_items ?? [])]
    .sort((a, b) => b.quantity - a.quantity)
    .map((si) => `${byId.get(si.order_item_id)?.product_name ?? '상품'} ×${si.quantity}`)
    .join(', ')
}

export interface ItemRemaining {
  item: OrderItem
  /** 살아 있는 송장들에 담은 수량 (exceptShipmentId 는 빼고) */
  packed: number
  /** 아직 어느 송장에도 담기지 않은 수량 */
  left: number
}

/** 주문 상품마다 남은 수량. 정정할 때는 그 송장 몫을 빼고 센다. */
export function remainingItems(order: Pick<OrderRow, 'order_items' | 'shipments'>,
                               exceptShipmentId?: string): ItemRemaining[] {
  const packed = new Map<string, number>()
  for (const shipment of liveShipments(order)) {
    if (shipment.id === exceptShipmentId) continue
    for (const si of shipment.shipment_items ?? []) {
      packed.set(si.order_item_id, (packed.get(si.order_item_id) ?? 0) + si.quantity)
    }
  }
  return (order.order_items ?? []).map((item) => {
    const done = packed.get(item.id) ?? 0
    return { item, packed: done, left: Math.max(0, item.quantity - done) }
  })
}
