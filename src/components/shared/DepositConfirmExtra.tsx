import { useEffect, useMemo, useState } from 'react'
import { isDemoFarmOrderId } from '../../lib/demoFarmOrders'
import { formatPrice } from '../../lib/format'
import { invokeFunction } from '../../lib/functions'
import { supabase } from '../../lib/supabase'
import { ConfirmDialog } from '../ui/ConfirmDialog'

const FORCE = '__force__'

interface UnmatchedDeposit {
  id: string
  farm_id: string | null
  amount: number
  depositor_name: string | null
  occurred_at: string
  provider: string
}

function when(value: string) {
  return new Date(value).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function DepositConfirmExtra({
  orderId,
  farmId,
  orderCreatedAt,
  depositCode,
  dueAmount,
  farmScoped = false,
  onConfirmed,
}: {
  orderId: string
  farmId: string
  /** 주문 시점 이후 입금만 후보로 보여 준다. */
  orderCreatedAt: string
  depositCode: string
  dueAmount: number
  /** 농가 화면이면 그 농가 입금만. 전체 admin 은 미지정 입금도 고를 수 있다. */
  farmScoped?: boolean
  onConfirmed: () => void
}) {
  const [deposits, setDeposits] = useState<UnmatchedDeposit[]>([])
  const [picked, setPicked] = useState('')
  const [forceOpen, setForceOpen] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function loadDeposits() {
    if (isDemoFarmOrderId(orderId)) {
      setDeposits([])
      return
    }
    let query = supabase
      .from('deposit_transactions')
      .select('id, farm_id, amount, depositor_name, occurred_at, provider')
      .eq('match_status', 'unmatched')
      .gte('occurred_at', orderCreatedAt)
      .order('occurred_at', { ascending: false })
    if (farmScoped) query = query.eq('farm_id', farmId)
    const { data } = await query
    const rows = (data as UnmatchedDeposit[]) ?? []
    setDeposits(farmScoped ? rows : rows.filter((row) => !row.farm_id || row.farm_id === farmId))
  }

  useEffect(() => {
    void loadDeposits()
  }, [orderId, farmId, farmScoped, orderCreatedAt])

  const options = useMemo(
    () =>
      [...deposits].sort((a, b) => {
        const aSame = a.amount === dueAmount ? 0 : 1
        const bSame = b.amount === dueAmount ? 0 : 1
        return aSame - bSame
      }),
    [deposits, dueAmount],
  )

  async function matchDeposit(depositId: string) {
    setError('')
    setPending(true)
    try {
      if (!isDemoFarmOrderId(orderId)) {
        await invokeFunction('match-deposit', { action: 'match', depositId, orderId })
      }
      onConfirmed()
    } catch (err) {
      setError(err instanceof Error ? err.message : '입금을 연결하지 못했습니다.')
      setPicked('')
    } finally {
      setPending(false)
    }
  }

  async function forceConfirm() {
    setError('')
    setPending(true)
    try {
      if (!isDemoFarmOrderId(orderId)) {
        await invokeFunction('confirm-deposit', { orderId, provider: 'manual' })
      }
      setForceOpen(false)
      onConfirmed()
    } catch (err) {
      setError(err instanceof Error ? err.message : '입금 확인에 실패했습니다.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-muted">입금코드 {depositCode}</p>
      <select
        aria-label="입금 내역"
        className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs"
        value={picked}
        disabled={pending}
        onChange={(e) => {
          const value = e.target.value
          if (value === FORCE) {
            setPicked('')
            setForceOpen(true)
            return
          }
          setPicked(value)
          if (value) void matchDeposit(value)
        }}
      >
        <option value="">입금 내역에서 고르기</option>
        {options.map((row) => (
          <option key={row.id} value={row.id}>
            {formatPrice(row.amount)} · {row.depositor_name || '입금자명 없음'} · {when(row.occurred_at)}
            {row.amount === dueAmount ? ' · 금액 같음' : ' · 금액 다름'}
          </option>
        ))}
        <option value={FORCE}>입금 연결 없이 확인</option>
      </select>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <ConfirmDialog
        open={forceOpen}
        title="입금 연결없이 입금완료처리하시겠습니까?"
        description="입금 내역에 연결하지 않고 이 주문을 입금완료로 바꿉니다."
        confirmLabel="입금완료 처리"
        pending={pending}
        onConfirm={() => void forceConfirm()}
        onCancel={() => {
          if (!pending) setForceOpen(false)
        }}
      />
    </div>
  )
}
