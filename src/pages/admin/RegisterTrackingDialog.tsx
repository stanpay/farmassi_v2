import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button'
import { ErrorText } from '../../components/ui/Feedback'
import { Input, Select } from '../../components/ui/Field'
import { CARRIERS, CARRIER_NAME, DEFAULT_CARRIER_ID } from '../../lib/carriers'
import { invokeFunction } from '../../lib/functions'
import { liveShipments, remainingItems, shipmentItemsLabel } from '../../lib/shipments'
import { OrderNoCombobox, type RecentOrder } from './OrderNoCombobox'

// 송장번호 직접 등록 (서버 RPC register-tracking).
// 한 주문에 송장을 여러 개 둘 수 있다. 송장마다 담은 상품·수량을 고른다(남은 수량 안에서).
// 이미 등록한 송장은 '정정'으로 번호·택배사·담은 상품을 고친다.
// 등록만으로는 알림톡이 나가지 않는다. 택배사 기록(접수)이 Delivery Tracker 에 뜨면
// 서버가 주문을 배송중으로 바꾸고 배송시작(택배번호 안내) 알림톡을 보낸다.

interface RegisterResult {
  orderNo: string
  trackingNumber: string
  tracked: 'not_configured' | 'started' | 'already_started' | 'waiting' | 'error' | 'auth_error'
  webhook?: 'registered' | 'not_configured' | 'error'
}

const TRACKED_MESSAGE: Record<RegisterResult['tracked'], string> = {
  started: '택배사 접수가 이미 확인되어 배송중으로 바꾸고 배송시작 알림톡을 보냈습니다.',
  already_started: '이미 접수 처리된 송장입니다.',
  waiting: '아직 택배사 기록이 없습니다. 접수가 뜨면 배송중으로 바꾸고 배송시작 알림톡을 보냅니다.',
  error: '배송 조회에 실패했습니다. 10분 뒤 다시 확인합니다.',
  auth_error: '배송 조회 키가 만료됐거나 잘못됐습니다. 관리자에게 알렸습니다.',
  not_configured: '배송 조회(Delivery Tracker) 키가 아직 없어 접수 확인과 배송시작 알림톡이 멈춰 있습니다.',
}

function resolveCarrierId(preferred?: string | null) {
  if (preferred && CARRIERS.some((c) => c.id === preferred)) return preferred
  return DEFAULT_CARRIER_ID
}

export function RegisterTrackingDialog({
  open,
  orders,
  defaultCarrierId,
  onClose,
  onSaved,
}: {
  open: boolean
  /** 등록할 수 있는 주문 (이 화면의 입금완료·송장 발급 완료·배송중) */
  orders: RecentOrder[]
  /** 농가 기본 택배사. 주문을 고르면 그 농가 택배사로 바뀐다. */
  defaultCarrierId?: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const [orderNo, setOrderNo] = useState('')
  const [order, setOrder] = useState<RecentOrder | null>(null)
  const [carrierId, setCarrierId] = useState<string>(() => resolveCarrierId(defaultCarrierId))
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<RegisterResult | null>(null)
  /** 정정할 송장 id. null 이면 새 송장 추가 */
  const [editId, setEditId] = useState<string | null>(null)
  /** 주문 상품 id → 이 송장에 담을 수량 (문자열: 입력 중 빈칸 허용) */
  const [qty, setQty] = useState<Record<string, string>>({})

  const existing = useMemo(
    () => (order ? liveShipments(order).filter((s) => s.tracking_number) : []),
    [order],
  )
  const remaining = useMemo(
    () => (order ? remainingItems(order, editId ?? undefined) : []),
    [order, editId],
  )

  /** 새 송장은 남은 수량을, 정정은 그 송장에 담긴 수량을 미리 채운다. */
  function prefill(picked: RecentOrder | null, shipmentId: string | null) {
    if (!picked) {
      setQty({})
      return
    }
    const shipment = shipmentId ? liveShipments(picked).find((s) => s.id === shipmentId) : null
    const next: Record<string, string> = {}
    for (const row of remainingItems(picked, shipmentId ?? undefined)) {
      const inShipment = shipment?.shipment_items?.find((si) => si.order_item_id === row.item.id)?.quantity
      next[row.item.id] = String(shipment ? (inShipment ?? 0) : row.left)
    }
    setQty(next)
    if (shipment) {
      setCarrierId(resolveCarrierId(shipment.carrier_id ?? picked.farms?.carrier_id ?? defaultCarrierId))
      setNumber(shipment.tracking_number ?? '')
    }
  }

  // 등록하면 화면이 주문 목록을 다시 읽는다. 고른 주문도 새 것으로 바꿔야 남은 수량·기존 송장이 맞는다.
  // 방금 등록했으면 다음 등록을 위해 '새 송장 추가'와 남은 수량으로 되돌린다.
  useEffect(() => {
    if (!order) return
    const fresh = orders.find((o) => o.id === order.id)
    if (!fresh || fresh === order) return
    setOrder(fresh)
    if (result) {
      setEditId(null)
      prefill(fresh, null)
    }
    // prefill·result 는 이 시점 값이면 된다. 주문 목록이 바뀔 때만 다시 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders])

  function choose(picked: RecentOrder) {
    setOrder(picked)
    setEditId(null)
    setNumber('')
    setCarrierId(resolveCarrierId(picked.farms?.carrier_id ?? defaultCarrierId))
    prefill(picked, null)
    setError('')
    setResult(null)
  }

  useEffect(() => {
    if (!open) return
    setOrderNo('')
    setOrder(null)
    setCarrierId(resolveCarrierId(defaultCarrierId))
    setNumber('')
    setError('')
    setResult(null)
    setEditId(null)
    setQty({})
  }, [open, defaultCarrierId])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pending) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, pending, onClose])

  function findTyped() {
    const no = orderNo.trim().toUpperCase()
    if (!no) return
    const hit = orders.find((o) => o.order_no === no)
    if (hit) {
      choose(hit)
    } else {
      setOrder(null)
      setError(`${no} 는 송장을 등록할 수 있는 주문(입금완료·송장 발급 완료·배송중)에 없습니다.`)
    }
  }

  async function save() {
    if (!order) return
    setPending(true)
    setError('')
    setResult(null)
    try {
      const data = await invokeFunction<RegisterResult>('register-tracking', {
        orderId: order.id,
        ...(editId ? { shipmentId: editId } : {}),
        carrierId,
        trackingNumber: number,
        items: chosenItems,
      })
      setResult(data)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPending(false)
    }
  }

  if (!open) return null
  const digits = number.replace(/[\s-]/g, '')
  const numberOk = /^\d{9,14}$/.test(digits)
  const chosenItems = remaining
    .map((row) => ({ orderItemId: row.item.id, quantity: Number(qty[row.item.id] || 0) }))
    .filter((item) => item.quantity > 0)
  const overLimit = remaining.find((row) => Number(qty[row.item.id] || 0) > row.left)
  const badQty = remaining.some((row) => !/^\d*$/.test(qty[row.item.id] ?? ''))
  const itemsOk = chosenItems.length > 0 && !overLimit && !badQty
  const allPacked = !editId && remaining.length > 0 && remaining.every((row) => row.left === 0)

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="닫기" disabled={pending} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="register-tracking-title"
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-lg"
      >
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 id="register-tracking-title" className="text-lg font-bold">
            송장번호 직접 등록
          </h2>
          <p className="mt-1 text-xs text-muted">
            택배사 접수가 확인되면 주문이 배송중으로 바뀌고 손님에게 그 송장의 배송시작 알림톡이 갑니다.
            상자를 나눠 보내면 송장을 하나씩 추가하세요.
          </p>
        </div>

        <form
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!order) findTyped()
            else if (numberOk && itemsOk && !result) void save()
          }}
        >
          <OrderNoCombobox
            value={orderNo}
            onChange={(value) => {
              setOrderNo(value)
              setResult(null)
              // 칸을 고치면 고른 주문을 내린다. 칸과 다른 주문에 등록하지 않게.
              if (order && value.trim().toUpperCase() !== order.order_no) setOrder(null)
            }}
            orders={orders}
            onPick={(picked) => {
              setOrderNo(picked.order_no)
              choose(picked)
            }}
            emptyText="송장을 등록할 수 있는 주문(입금완료·송장 발급 완료·배송중)에 없습니다."
          />

          {order && (
            <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm">
              {order.order_no} · {order.farms?.name ?? '농가'} ·{' '}
              {order.sender_name || order.depositor_name || order.recipient_name || '이름 없음'}
            </p>
          )}

          {order && existing.length > 0 && (
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-sm font-medium">송장</legend>
              {[null, ...existing].map((shipment, index) => (
                <label key={shipment?.id ?? 'new'} className="flex items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="register-tracking-target"
                    className="mt-0.5 accent-primary"
                    checked={editId === (shipment?.id ?? null)}
                    onChange={() => {
                      setEditId(shipment?.id ?? null)
                      if (!shipment) setNumber('')
                      prefill(order, shipment?.id ?? null)
                      setResult(null)
                    }}
                  />
                  {shipment ? (
                    <span>
                      정정 · 송장 {index}/{existing.length} {CARRIER_NAME[shipment.carrier_id ?? ''] ?? shipment.provider}{' '}
                      {shipment.tracking_number}
                      <span className="block text-xs text-muted">{shipmentItemsLabel(order, shipment) || '담긴 상품 없음'}</span>
                    </span>
                  ) : (
                    <span>새 송장 추가 (상자를 나눠 보낼 때)</span>
                  )}
                </label>
              ))}
            </fieldset>
          )}

          {order && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">이 송장에 담은 상품</p>
              {remaining.map((row) => (
                <label key={row.item.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {row.item.product_name}
                    <span className="ml-1 text-xs text-muted">
                      주문 {row.item.quantity} · 남음 {row.left}
                    </span>
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${row.item.product_name} 수량`}
                    className="w-16 rounded-lg border border-gray-200 px-2 py-1 text-right"
                    value={qty[row.item.id] ?? ''}
                    onChange={(e) => {
                      setQty((prev) => ({ ...prev, [row.item.id]: e.target.value.replace(/\D/g, '') }))
                      setResult(null)
                    }}
                  />
                </label>
              ))}
              {allPacked && (
                <p className="text-xs text-amber-700">
                  모든 상품이 이미 송장에 담겼습니다. 기존 송장을 정정하거나, 송장을 취소한 뒤 다시 등록하세요.
                </p>
              )}
              {overLimit && (
                <p className="text-xs text-red-600">
                  {overLimit.item.product_name}: 남은 수량은 {overLimit.left}개입니다.
                </p>
              )}
            </div>
          )}

          <Select label="택배사" value={carrierId} onChange={(e) => setCarrierId(e.target.value)}>
            {CARRIERS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input
            label="송장번호"
            value={number}
            inputMode="numeric"
            autoComplete="off"
            placeholder="숫자만 (하이픈·띄어쓰기는 빼고 저장)"
            onChange={(e) => {
              setNumber(e.target.value)
              setResult(null)
            }}
            aria-invalid={number !== '' && !numberOk}
          />
          {number !== '' && !numberOk && <p className="text-xs text-red-600">송장번호는 숫자 9~14자리입니다.</p>}

          {error && <ErrorText>{error}</ErrorText>}
          {result && (
            <p className="text-sm text-primary" role="status">
              {result.orderNo} 에 {result.trackingNumber} 를 등록했습니다. {TRACKED_MESSAGE[result.tracked]}
              {result.tracked === 'waiting' &&
                (result.webhook === 'registered'
                  ? ' 접수되면 Delivery Tracker 가 바로 알려 줍니다(웹훅).'
                  : ' 웹훅을 걸지 못해 10분마다 조회해 확인합니다.')}
            </p>
          )}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>

        <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
          <Button type="button" variant="ghost" fullWidth disabled={pending} onClick={onClose}>
            닫기
          </Button>
          <Button
            type="button"
            fullWidth
            disabled={pending || !order || !numberOk || !itemsOk || Boolean(result)}
            onClick={() => void save()}
          >
            {pending ? '등록 중...' : result ? '등록함' : editId ? '정정' : existing.length > 0 ? '추가 등록' : '등록'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
