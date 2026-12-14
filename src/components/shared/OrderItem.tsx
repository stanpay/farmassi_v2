import { CalendarDays, ChevronDown, MessageSquare, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import type { OrderListModel } from '../../types/orderList'
import { formatYmd } from '../../lib/deliveryEstimate'
import { formatPrice } from '../../lib/format'
import { maskAddress, maskPersonName, maskPhone } from '../../lib/privacy'
import { statusColors, statusLabels } from '../../lib/orderStatus'
import { Card } from '../ui/Card'
import { SensitiveContent } from './SensitiveContent'

interface OrderItemProps {
  order: OrderListModel
  selected?: boolean
  onSelect?: (id: string) => void
  extra?: ReactNode
  /** 이름·연락처·주소를 민감 콘텐츠로 가린다 */
  maskSensitive?: boolean
  /** 입금 확인 등: 입금자명을 카드 최상단에 크게 보여 준다 */
  emphasizeDepositor?: boolean
}

/** 출고일·도착 예정. 고르지 않은 주문은 계산한 가장 빠른 날. */
export function OrderShipDates({
  plan,
  requestedShipDate,
}: {
  plan?: { shipDate: string; arrivalDate: string; chosen: boolean } | null
  requestedShipDate?: string | null
}) {
  const shipDate = plan?.shipDate ?? requestedShipDate
  if (!shipDate) return null
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-gray-900">
      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span>출고일 {formatYmd(shipDate)}</span>
      {plan && (
        <>
          <span>· 도착 예정 {formatYmd(plan.arrivalDate)}</span>
          <span className="text-xs font-normal text-muted">
            {plan.chosen ? '날짜 지정' : '지정 안 함 · 가장 빠른 날'}
          </span>
        </>
      )}
    </p>
  )
}

export function OrderItem({
  order,
  selected,
  onSelect,
  extra,
  maskSensitive = false,
  emphasizeDepositor = false,
}: OrderItemProps) {
  const depositorLabel = order.depositorName?.trim() || order.depositCode?.trim() || null

  return (
    <Card className={selected ? 'ring-2 ring-primary' : ''}>
      <div className="flex items-start gap-3">
        {onSelect && (
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onSelect(order.id)}
            className="mt-1 h-4 w-4 rounded accent-primary"
          />
        )}
        <div className="flex-1 min-w-0">
          {emphasizeDepositor && (
            <div className="mb-3 border-b border-gray-100 pb-3">
              <p className="text-xs font-medium text-muted">입금자명</p>
              <p className="mt-0.5 text-2xl font-bold tracking-tight text-gray-900 break-words">
                {depositorLabel || '입금자명 없음'}
              </p>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h4 className="font-semibold text-gray-900 truncate">
                  {maskSensitive ? (
                    <SensitiveContent
                      label="이름"
                      preview={maskPersonName(order.customerName)}
                      className="align-middle"
                    >
                      {order.customerName}
                    </SensitiveContent>
                  ) : (
                    order.customerName
                  )}
                </h4>
                {order.reorderCount != null && order.reorderCount >= 2 && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    재주문 {order.reorderCount}회
                  </span>
                )}
              </div>
              {(order.orderNo || order.addedBy) && (
                <p className="text-xs text-muted">
                  {order.orderNo}
                  {order.addedBy && (
                    <span className="ml-1.5 rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">
                      직접 추가 · {order.addedBy}
                    </span>
                  )}
                </p>
              )}
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusColors[order.status]}`}>
              {statusLabels[order.status]}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-700">{order.productSummary}</p>
          <p className="mt-0.5 text-sm text-muted">
            {maskSensitive && order.address ? (
              <SensitiveContent label="주소" preview={maskAddress(order.address)}>
                {order.address}
              </SensitiveContent>
            ) : (
              <span className="truncate">{order.address}</span>
            )}
          </p>
          {order.customerPhone && (
            maskSensitive ? (
              <div className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <SensitiveContent label="연락처" preview={maskPhone(order.customerPhone)}>
                  <a
                    href={`tel:${order.customerPhone.replace(/[^0-9+]/g, '')}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:text-primary"
                  >
                    {order.customerPhone}
                  </a>
                </SensitiveContent>
              </div>
            ) : (
              <a
                href={`tel:${order.customerPhone.replace(/[^0-9+]/g, '')}`}
                onClick={(e) => e.stopPropagation()}
                className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                {order.customerPhone}
              </a>
            )
          )}
          <OrderShipDates plan={order.deliveryPlan} requestedShipDate={order.requestedShipDate} />
          {order.memo && (
            <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-sm text-amber-900">
              <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <p>
                <span className="font-medium">요청사항</span>
                <span className="text-amber-700"> · {order.memo}</span>
              </p>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between">
            <span className="font-semibold text-primary">{formatPrice(order.amount)}</span>
            <span className="text-xs text-muted">{order.orderDate}</span>
          </div>
          {order.trackingNumber && (
            <p className="mt-1 text-xs text-muted">운송장: {order.trackingNumber}</p>
          )}
          {(order.depositorName || order.depositorPhone) && (
            <p className="mt-2 text-sm text-gray-800">
              <span className="text-muted">입금자</span>
              {order.depositorName ? ` ${order.depositorName}` : ''}
              {order.depositorPhone && (
                maskSensitive ? (
                  <>
                    {' · '}
                    <SensitiveContent label="입금자 연락처" preview={maskPhone(order.depositorPhone)}>
                      <a
                        href={`tel:${order.depositorPhone.replace(/[^0-9+]/g, '')}`}
                        onClick={(e) => e.stopPropagation()}
                        className="hover:text-primary"
                      >
                        {order.depositorPhone}
                      </a>
                    </SensitiveContent>
                  </>
                ) : (
                  <>
                    {' · '}
                    <a
                      href={`tel:${order.depositorPhone.replace(/[^0-9+]/g, '')}`}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:text-primary"
                    >
                      {order.depositorPhone}
                    </a>
                  </>
                )
              )}
            </p>
          )}
          <OrderDetails order={order} maskSensitive={maskSensitive} />
          {extra}
        </div>
      </div>
    </Card>
  )
}

/** 한 줄. 값이 없으면 아예 그리지 않는다 — 빈 칸이 늘어서면 읽기 어렵다. */
function Row({
  label,
  value,
  sensitive,
  preview,
}: {
  label: string
  value?: string | null
  sensitive?: boolean
  preview?: string
}) {
  if (!value) return null
  return (
    <div className="flex gap-2">
      <dt className="w-16 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-gray-800">
        {sensitive ? (
          <SensitiveContent label={label} preview={preview ?? value}>
            {value}
          </SensitiveContent>
        ) : (
          value
        )}
      </dd>
    </div>
  )
}

/**
 * 주문자가 적어 낸 정보 전부.
 *
 * 카드에 다 펼치면 목록을 훑을 수가 없어서 접어 둔다. `details` 를 쓰면
 * 열고 닫는 상태를 따로 들고 있지 않아도 된다.
 */
function OrderDetails({ order, maskSensitive }: { order: OrderListModel; maskSensitive?: boolean }) {
  const hasSender = Boolean(
    order.senderName || order.senderPhone || order.senderAddress || order.senderAddressDetail,
  )
  const hasMoney = order.itemsAmount !== undefined || order.depositDueAmount !== undefined
  // 받는분·입금자는 카드 본문에 이미 있다. 여기엔 보내는 분·금액·코드만 둔다.
  if (!hasSender && !hasMoney && !order.memo && !order.depositCode && !order.orderNo && !order.addedBy) {
    return null
  }

  return (
    <details className="group mt-2 rounded-lg border border-gray-100 bg-gray-50/60">
      <summary className="flex cursor-pointer list-none items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-muted hover:text-gray-700">
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
        주문자 작성 정보
      </summary>
      <dl className="space-y-1 px-2.5 pb-2.5 text-xs">
        {hasSender && (
          <>
            <Row
              label="보내는 분"
              value={order.senderName}
              sensitive={maskSensitive}
              preview={order.senderName ? maskPersonName(order.senderName) : undefined}
            />
            <Row
              label="연락처"
              value={order.senderPhone}
              sensitive={maskSensitive}
              preview={order.senderPhone ? maskPhone(order.senderPhone) : undefined}
            />
            <Row
              label="주소"
              value={order.senderAddress}
              sensitive={maskSensitive}
              preview={order.senderAddress ? maskAddress(order.senderAddress) : undefined}
            />
            {/*
              주소는 우편번호·도로명·상세를 합쳐 한 줄로 보여 준다. 상세주소만
              적고 주소는 비운 주문이 있어서, 그럴 때는 상세만이라도 내보낸다.
            */}
            {!order.senderAddress && (
              <Row
                label="상세주소"
                value={order.senderAddressDetail}
                sensitive={maskSensitive}
                preview={order.senderAddressDetail ? maskAddress(order.senderAddressDetail) : undefined}
              />
            )}
            <div className="!mt-2 border-t border-gray-200 pt-2" />
          </>
        )}
        <Row label="요청사항" value={order.memo} />
        <Row
          label="상품 금액"
          value={order.itemsAmount === undefined ? null : formatPrice(order.itemsAmount)}
        />
        <Row
          label="배송비"
          value={order.shippingFee === undefined ? null : formatPrice(order.shippingFee)}
        />
        <Row label="합계" value={formatPrice(order.amount)} />
        {/* 손님이 실제로 보낼 금액. 합계와 다르면 그때만 따로 보여 준다. */}
        {order.depositDueAmount !== undefined && order.depositDueAmount !== order.amount && (
          <Row label="입금 금액" value={formatPrice(order.depositDueAmount)} />
        )}
        <Row label="입금코드" value={order.depositCode} />
        <Row label="주문번호" value={order.orderNo} />
        {order.addedBy && <Row label="추가한 사람" value={order.addedBy} />}
        <Row label="주문일시" value={order.orderDate} />
      </dl>
    </details>
  )
}
