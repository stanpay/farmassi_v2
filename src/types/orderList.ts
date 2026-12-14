import type { OrderStatus } from './models'

export interface OrderListModel {
  id: string
  customerName: string
  customerPhone?: string | null
  productSummary: string
  amount: number
  address: string
  status: OrderStatus
  orderDate: string
  /** 고른 출고일(YYYY-MM-DD). 고르지 않았으면 null — 가장 이른 출고일에 나간다. */
  requestedShipDate?: string | null
  /** 출고일·도착 예정일. 고르지 않은 주문도 계산해서 보여 준다. */
  deliveryPlan?: { shipDate: string; arrivalDate: string; chosen: boolean } | null
  trackingNumber?: string | null
  memo?: string | null
  orderNo?: string
  /**
   * 주문자가 적어 낸 나머지. 카드에 다 펼치면 목록을 훑을 수가 없어서
   * '주문자 작성 정보' 안에 접어 둔다.
   */
  senderName?: string | null
  senderPhone?: string | null
  senderAddress?: string | null
  senderAddressDetail?: string | null
  depositorName?: string | null
  depositorPhone?: string | null
  itemsAmount?: number
  shippingFee?: number
  depositDueAmount?: number
  depositCode?: string | null
  /** 농가가 직접 추가한 주문이면 추가한 사람 이름. 스토어 주문은 없음 */
  addedBy?: string | null
  /** 같은 연락처 기준 N번째 주문(2 이상이면 재주문). 없으면 첫 주문 */
  reorderCount?: number
}
