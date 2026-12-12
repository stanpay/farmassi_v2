import { Download } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { ErrorText } from '../ui/Feedback'
import { isDemoFarmOrderId, updateDemoFarmOrderStatus } from '../../lib/demoFarmOrders'
import { CARRIER_NAME, DEFAULT_CARRIER_ID } from '../../lib/carriers'
import { ordersMissingZonecode } from '../../lib/kpostParcelExcel'
import { downloadParcelExcel, type ParcelFarm } from '../../lib/parcelExcel'
import type { OrderRow } from '../../lib/orders'
import { supabase } from '../../lib/supabase'

interface ParcelExcelExportProps {
  orders: OrderRow[]
  /** 이 농가의 기본 택배사 양식으로 만든다. 보내는 분 칸에도 쓰인다. */
  farm: ParcelFarm
  /** 입금완료 → 송장 발급 완료(packing) 반영 뒤 목록 갱신 */
  onUpdated?: () => void
  /** 배송 일시정지 중이면 사유. 있으면 내보내기를 막는다. */
  pausedReason?: string | null
}

export function ParcelExcelExport({ orders, farm, onUpdated, pausedReason }: ParcelExcelExportProps) {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const carrierId = farm.carrier_id || DEFAULT_CARRIER_ID
  const missingZip = ordersMissingZonecode(orders)

  return (
    <div className="space-y-2">
      {pausedReason && (
        <p className="text-xs text-amber-700">{pausedReason}</p>
      )}
      {missingZip.length > 0 && (
        <p className="text-xs text-amber-700">
          우편번호가 없는 주문이 {missingZip.length}건 있습니다. {CARRIER_NAME[carrierId] ?? '택배사'} 접수에서 실패할 수 있습니다.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      {message && <p className="text-sm text-primary">{message}</p>}
      <Button
        disabled={orders.length === 0 || busy || Boolean(pausedReason)}
        onClick={async () => {
          setError('')
          setMessage('')
          setBusy(true)
          try {
            await downloadParcelExcel(orders, farm)
            const paidOrders = orders.filter((order) => order.status === 'paid')
            // 세션 더미 주문은 API 없이 로컬만 입금완료 → 송장 발급 완료
            for (const order of paidOrders) {
              if (isDemoFarmOrderId(order.id)) {
                updateDemoFarmOrderStatus(order.farm_id, order.id, 'packing')
              }
            }
            const realIds = paidOrders.filter((order) => !isDemoFarmOrderId(order.id)).map((order) => order.id)
            // 아직 입금완료인 주문만 바꾼다. 목록을 띄워 둔 사이 취소된 주문을 되살리지 않는다.
            const results = await Promise.all(
              realIds.map((id) =>
                supabase.from('orders').update({ status: 'packing' }).eq('id', id).eq('status', 'paid').select('id'),
              ),
            )
            const changed =
              paidOrders.length - realIds.length + results.filter((r) => !r.error && (r.data ?? []).length > 0).length
            if (paidOrders.length > 0) onUpdated?.()
            setMessage(
              changed > 0
                ? `${orders.length}건 엑셀을 다운로드했습니다. ${changed}건을 송장 발급 완료로 변경했습니다.`
                : `${orders.length}건 엑셀을 다운로드했습니다.`,
            )
            if (changed < paidOrders.length) {
              setError(`${paidOrders.length - changed}건은 송장 발급 완료로 바꾸지 못했습니다. 주문 상태를 확인해주세요.`)
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : '엑셀을 만들지 못했습니다.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Download className="h-4 w-4" />
        엑셀 다운로드 ({orders.length})
      </Button>
    </div>
  )
}
