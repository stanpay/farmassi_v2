import { useState } from 'react'
import { notifyOrderStatusAlimtalk } from '../../lib/alimtalk'
import { statusLabels } from '../../lib/orderStatus'
import { supabase } from '../../lib/supabase'
import type { OrderStatus } from '../../types/models'
import { ErrorText } from '../ui/Feedback'

/** 주문 한 건의 상태를 바꾼다. 관리자 주문·송장 화면이 같이 쓴다. */
export function OrderStatusSelect({
  orderId,
  status,
  onChanged,
}: {
  orderId: string
  status: OrderStatus
  onChanged: () => void | Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function change(next: OrderStatus) {
    setBusy(true)
    setError('')
    const { error: failed } = await supabase.from('orders').update({ status: next }).eq('id', orderId)
    if (failed) setError('상태를 바꾸지 못했습니다. 다시 시도해주세요.')
    else notifyOrderStatusAlimtalk(orderId, next)
    await onChanged()
    setBusy(false)
  }

  return (
    <>
      <select
        aria-label="주문 상태"
        className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs"
        value={status}
        disabled={busy}
        onChange={(e) => void change(e.target.value as OrderStatus)}
      >
        {(Object.keys(statusLabels) as OrderStatus[]).map((id) => (
          <option key={id} value={id}>
            {statusLabels[id]}
          </option>
        ))}
      </select>
      <ErrorText>{error}</ErrorText>
    </>
  )
}
