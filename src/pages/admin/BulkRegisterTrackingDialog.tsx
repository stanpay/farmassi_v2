import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { ErrorText } from '../../components/ui/Feedback'
import { Select } from '../../components/ui/Field'
import { CARRIERS, DEFAULT_CARRIER_ID } from '../../lib/carriers'
import {
  compareDeliveryMatch,
  liveTrackingNumbers,
  matchDeliveryStatusRows,
  parseDeliveryStatusExcel,
  type MatchCandidate,
  type MatchedDeliveryRow,
} from '../../lib/deliveryStatusExcel'
import { invokeFunction } from '../../lib/functions'
import type { OrderRow } from '../../lib/orders'
import { unwrapFarm } from '../../lib/orders'
import { remainingItems } from '../../lib/shipments'

type RegisterResult = {
  orderNo: string
  trackingNumber: string
  tracked: string
}

function scoreClass(score: number) {
  if (score >= 100) return 'text-emerald-700'
  if (score >= 70) return 'text-amber-700'
  if (score > 0) return 'text-orange-700'
  return 'text-red-600'
}

function candidateFromOrder(row: MatchedDeliveryRow, order: OrderRow): MatchCandidate {
  const { score, reasons, diffs } = compareDeliveryMatch(row, order)
  const existing = liveTrackingNumbers(order)
  return {
    orderId: order.id,
    orderNo: order.order_no,
    label: `${order.order_no} · ${unwrapFarm(order.farms).name} · ${order.recipient_name || '이름 없음'}`,
    score,
    reasons,
    diffs,
    existingTracking: existing,
  }
}

export function BulkRegisterTrackingDialog({
  open,
  orders,
  defaultCarrierId,
  onClose,
  onSaved,
}: {
  open: boolean
  /** 입금완료·송장 발급 완료·배송중 주문 */
  orders: OrderRow[]
  defaultCarrierId?: string
  onClose: () => void
  onSaved: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [carrierId, setCarrierId] = useState(defaultCarrierId || DEFAULT_CARRIER_ID)
  const [rows, setRows] = useState<MatchedDeliveryRow[]>([])
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [parsing, setParsing] = useState(false)
  const [pending, setPending] = useState(false)
  const [progress, setProgress] = useState('')
  const [doneCount, setDoneCount] = useState(0)

  useEffect(() => {
    if (!open) return
    setCarrierId(defaultCarrierId || CARRIERS.find((c) => c.id === 'kr.cjlogistics')?.id || DEFAULT_CARRIER_ID)
    setRows([])
    setFileName('')
    setError('')
    setParsing(false)
    setPending(false)
    setProgress('')
    setDoneCount(0)
    if (fileRef.current) fileRef.current.value = ''
  }, [open, defaultCarrierId])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pending && !parsing) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, pending, parsing, onClose])

  const selectedRows = useMemo(
    () => rows.filter((row) => row.selected && row.matchedOrderId),
    [rows],
  )
  const stats = useMemo(() => {
    const matched = rows.filter((r) => r.matchedOrderId).length
    const ambiguous = rows.filter((r) => r.confidence === 'ambiguous' || r.confidence === 'none').length
    return { total: rows.length, matched, ambiguous, selected: selectedRows.length }
  }, [rows, selectedRows.length])

  async function onFile(file: File | null) {
    if (!file) return
    setParsing(true)
    setError('')
    setDoneCount(0)
    setProgress('')
    try {
      const buffer = await file.arrayBuffer()
      const parsed = await parseDeliveryStatusExcel(buffer)
      setRows(matchDeliveryStatusRows(parsed, orders))
      setFileName(file.name)
    } catch (e) {
      setRows([])
      setFileName('')
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setParsing(false)
    }
  }

  function updateRow(rowIndex: number, patch: Partial<MatchedDeliveryRow>) {
    setRows((prev) => prev.map((row) => (row.rowIndex === rowIndex ? { ...row, ...patch } : row)))
  }

  async function confirm() {
    if (selectedRows.length === 0) return
    setPending(true)
    setError('')
    setDoneCount(0)
    const failures: string[] = []
    let ok = 0
    // 주문마다 이 창에서 방금 담은 수량. 같은 주문에 행이 둘이면 두 번째는 남은 것만 본다.
    const packedNow = new Map<string, Map<string, number>>()
    for (let i = 0; i < selectedRows.length; i += 1) {
      const row = selectedRows[i]
      setProgress(`${i + 1}/${selectedRows.length} 등록 중…`)
      const order = orders.find((o) => o.id === row.matchedOrderId)
      const done = packedNow.get(row.matchedOrderId!) ?? new Map<string, number>()
      // 미배정 잔여 수량 전부를 이 송장에 (다중 송장 기획서). 나눠 담으려면 직접 등록에서.
      const items = (order ? remainingItems(order) : [])
        .map((r) => ({ orderItemId: r.item.id, quantity: r.left - (done.get(r.item.id) ?? 0) }))
        .filter((item) => item.quantity > 0)
      if (items.length === 0) {
        failures.push(`${row.trackingNumber}: 남은 상품이 없습니다 (이미 모든 상품이 송장에 담김)`)
        continue
      }
      try {
        await invokeFunction<RegisterResult>('register-tracking', {
          orderId: row.matchedOrderId,
          carrierId,
          trackingNumber: row.trackingNumber,
          items,
        })
        for (const item of items) done.set(item.orderItemId, (done.get(item.orderItemId) ?? 0) + item.quantity)
        packedNow.set(row.matchedOrderId!, done)
        ok += 1
        setDoneCount(ok)
      } catch (e) {
        failures.push(
          `${row.trackingNumber}: ${e instanceof Error ? e.message : String(e)}`,
        )
      }
    }
    setPending(false)
    setProgress('')
    onSaved()
    if (failures.length === 0) {
      onClose()
      return
    }
    setError(`${ok}건 등록 · ${failures.length}건 실패\n${failures.slice(0, 5).join('\n')}`)
    // 성공한 행은 선택 해제
    const failedNumbers = new Set(
      failures.map((line) => line.split(':')[0]).filter(Boolean),
    )
    setRows((prev) =>
      prev.map((row) =>
        row.selected && row.matchedOrderId && !failedNumbers.has(row.trackingNumber)
          ? { ...row, selected: false }
          : row,
      ),
    )
  }

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="닫기"
        disabled={pending || parsing}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-register-tracking-title"
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-lg"
      >
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 id="bulk-register-tracking-title" className="text-lg font-bold">
            엑셀로 송장 일괄 등록
          </h2>
          <p className="mt-1 text-xs text-muted">
            CJ 배송현황 세부내역 엑셀을 올리면 받는분·주소·품목으로 주문에 맞춥니다. 표를 검수한 뒤 확인하세요.
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-48">
              <Select label="택배사" value={carrierId} onChange={(e) => setCarrierId(e.target.value)}>
                {CARRIERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={parsing || pending}
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {parsing ? '읽는 중…' : '엑셀 선택'}
              </Button>
              {fileName ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted">
                  <FileSpreadsheet className="h-4 w-4" />
                  {fileName}
                </span>
              ) : (
                <span className="text-sm text-muted">배송현황_세부내역_….xlsx</span>
              )}
            </div>
          </div>

          {rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>
                전체 <strong>{stats.total}</strong> · 자동매칭 <strong>{stats.matched}</strong> · 확인 대상{' '}
                <strong>{stats.selected}</strong>
              </span>
              {stats.ambiguous > 0 && (
                <span className="text-amber-700">미확정 {stats.ambiguous}건은 주문을 직접 고르세요</span>
              )}
              <button
                type="button"
                className="text-primary underline-offset-2 hover:underline"
                onClick={() =>
                  setRows((prev) =>
                    prev.map((row) => ({ ...row, selected: Boolean(row.matchedOrderId) })),
                  )
                }
              >
                매칭된 것만 선택
              </button>
              <button
                type="button"
                className="text-muted underline-offset-2 hover:underline"
                onClick={() => setRows((prev) => prev.map((row) => ({ ...row, selected: false })))}
              >
                선택 해제
              </button>
            </div>
          )}

          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">등록</th>
                    <th className="px-3 py-2 font-medium">운송장</th>
                    <th className="px-3 py-2 font-medium">엑셀 받는분</th>
                    <th className="px-3 py-2 font-medium">주소·품목</th>
                    <th className="px-3 py-2 font-medium">매칭 주문</th>
                    <th className="px-3 py-2 font-medium">점수</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const chosen = row.matchedOrderId
                      ? row.candidates.find((c) => c.orderId === row.matchedOrderId) ??
                        (() => {
                          const order = orders.find((o) => o.id === row.matchedOrderId)
                          return order ? candidateFromOrder(row, order) : null
                        })()
                      : null
                    const score = chosen?.score ?? 0
                    return (
                      <tr key={row.rowIndex} className="border-t border-gray-100 align-top">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.selected && Boolean(row.matchedOrderId)}
                            disabled={!row.matchedOrderId || pending}
                            onChange={(e) => updateRow(row.rowIndex, { selected: e.target.checked })}
                            aria-label={`${row.trackingNumber} 등록`}
                          />
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{row.trackingNumber}</td>
                        <td className="px-3 py-2">
                          <div>{row.recipientName || '—'}</div>
                          <div className="text-xs text-muted">{row.recipientPhone || ''}</div>
                        </td>
                        <td className="max-w-[14rem] px-3 py-2">
                          <div className="truncate" title={row.address}>
                            {row.address || '—'}
                          </div>
                          <div className="truncate text-xs text-muted" title={row.productName}>
                            {row.productName || ''}
                          </div>
                        </td>
                        <td className="min-w-[16rem] px-3 py-2">
                          <select
                            className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm"
                            value={row.matchedOrderId ?? ''}
                            disabled={pending}
                            onChange={(e) => {
                              const id = e.target.value || null
                              const order = id ? orders.find((o) => o.id === id) : null
                              const hit = order
                                ? row.candidates.find((c) => c.orderId === id) ?? candidateFromOrder(row, order)
                                : null
                              const nextCandidates =
                                hit && !row.candidates.some((c) => c.orderId === hit.orderId)
                                  ? [...row.candidates, hit].sort((a, b) => b.score - a.score)
                                  : row.candidates
                              updateRow(row.rowIndex, {
                                matchedOrderId: id,
                                selected: Boolean(id),
                                candidates: nextCandidates,
                                confidence: !id
                                  ? 'none'
                                  : hit && hit.score >= 100
                                    ? 'exact'
                                    : hit && hit.score >= 70
                                      ? 'high'
                                      : hit
                                        ? 'low'
                                        : 'none',
                              })
                            }}
                          >
                            <option value="">주문 선택…</option>
                            {(row.candidates.length > 0
                              ? row.candidates
                              : orders.map((order) => candidateFromOrder(row, order))
                            ).map((c) => (
                              <option key={c.orderId} value={c.orderId}>
                                {c.label} ({c.score}점)
                                {c.existingTracking.length > 0 ? ` · 송장 ${c.existingTracking.length}개` : ''}
                              </option>
                            ))}
                            {row.candidates.length > 0 &&
                              orders
                                .filter((o) => !row.candidates.some((c) => c.orderId === o.id))
                                .map((order) => {
                                  const c = candidateFromOrder(row, order)
                                  return (
                                    <option key={order.id} value={order.id}>
                                      {c.label} ({c.score}점)
                                    </option>
                                  )
                                })}
                          </select>
                          {chosen && chosen.existingTracking.length > 0 && (
                            <p className="mt-1 text-xs text-amber-700">
                              {chosen.existingTracking.includes(row.trackingNumber)
                                ? '이미 이 주문에 등록된 송장번호입니다'
                                : `송장 추가 (기존 ${chosen.existingTracking.length}개: ${chosen.existingTracking.join(', ')})`}
                            </p>
                          )}
                        </td>
                        <td className="min-w-[12rem] px-3 py-2">
                          {row.matchedOrderId ? (
                            <>
                              <p className={`text-sm font-semibold ${scoreClass(score)}`}>{score}점</p>
                              {score !== 100 && (chosen?.diffs?.length ?? 0) > 0 && (
                                <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
                                  {chosen!.diffs.map((diff) => (
                                    <li key={diff}>{diff}</li>
                                  ))}
                                </ul>
                              )}
                              {score !== 100 && (chosen?.diffs?.length ?? 0) === 0 && chosen?.reasons?.length ? (
                                <p className="mt-1 text-xs text-muted">일치: {chosen.reasons.join(' · ')}</p>
                              ) : null}
                              {score === 100 && (
                                <p className="mt-1 text-xs text-emerald-700">주문번호 일치</p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs font-medium text-red-600">미매칭</p>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {error && (
            <ErrorText>
              <span className="whitespace-pre-wrap">{error}</span>
            </ErrorText>
          )}
          {progress && (
            <p className="text-sm text-primary" role="status">
              {progress}
              {doneCount > 0 ? ` (완료 ${doneCount})` : ''}
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
          <Button type="button" variant="ghost" fullWidth disabled={pending || parsing} onClick={onClose}>
            닫기
          </Button>
          <Button
            type="button"
            fullWidth
            disabled={pending || parsing || selectedRows.length === 0}
            onClick={() => void confirm()}
          >
            {pending ? `등록 중… (${doneCount}/${selectedRows.length})` : `확인 · ${selectedRows.length}건 등록`}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
