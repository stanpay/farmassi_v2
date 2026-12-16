import { fullAddress } from './format'
import { digitsOnly } from './phone'
import type { OrderRow } from './orders'
import { unwrapFarm } from './orders'
import { liveShipments } from './shipments'

/** 주문에 이미 등록된(취소 아닌) 송장번호들. 한 주문에 여럿일 수 있다(다중 송장). */
export function liveTrackingNumbers(order: OrderRow): string[] {
  return liveShipments(order).map((s) => s.tracking_number).filter((n): n is string => Boolean(n))
}

/** CJ대한통운 배송현황 세부내역 등에서 읽은 한 줄. */
export type DeliveryStatusRow = {
  rowIndex: number
  trackingNumber: string
  outboundNo: string
  productName: string
  recipientName: string
  recipientPhone: string
  zonecode: string
  address: string
  memo: string
}

export type MatchCandidate = {
  orderId: string
  orderNo: string
  label: string
  score: number
  reasons: string[]
  /** 엑셀 값과 주문이 다른 항목. 100점이 아닐 때 검수 표에 보여 준다. */
  diffs: string[]
  /** 그 주문에 이미 등록된 송장번호들 */
  existingTracking: string[]
}

export type MatchConfidence = 'exact' | 'high' | 'low' | 'ambiguous' | 'none'

export type MatchedDeliveryRow = DeliveryStatusRow & {
  candidates: MatchCandidate[]
  matchedOrderId: string | null
  confidence: MatchConfidence
  selected: boolean
}

function cellText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim()
  }
  if (typeof value === 'object' && 'text' in value && typeof (value as { text: unknown }).text === 'string') {
    return (value as { text: string }).text.trim()
  }
  if (typeof value === 'object' && 'result' in value) {
    return cellText((value as { result: unknown }).result)
  }
  return ''
}

function normalizeHeader(value: string) {
  return value.replace(/\s+/g, '').toLowerCase()
}

function normalizeAddress(value: string) {
  return value
    .replace(/\s+/g, '')
    .replace(/특별자치도/g, '')
    .replace(/광역시|특별시|자치시/g, '')
    .toLowerCase()
}

/** 택배사 마스킹(최새*, 0107340****)과 주문 값이 맞는지. */
function matchesMasked(actual: string, masked: string) {
  const a = actual.trim()
  const m = masked.trim()
  if (!a || !m) return false
  if (!m.includes('*')) return a === m || a.includes(m) || m.includes(a)

  const escaped = m
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '.*')
  return new RegExp(`^${escaped}$`).test(a) || new RegExp(`^${escaped}`).test(a)
}

function matchesPhoneMask(phone: string, masked: string) {
  const digits = digitsOnly(phone)
  const maskDigits = masked.replace(/[^\d*]/g, '')
  if (!digits || !maskDigits) return false
  if (!maskDigits.includes('*')) return digits === digitsOnly(masked)
  const prefix = maskDigits.replace(/\*+$/, '')
  if (!prefix) return false
  return digits.startsWith(prefix)
}

function productNames(order: OrderRow) {
  return (order.order_items ?? []).map((item) => item.product_name).filter(Boolean)
}

function orderLabel(order: OrderRow) {
  const farm = unwrapFarm(order.farms).name
  const name = order.recipient_name || order.sender_name || order.depositor_name || '이름 없음'
  return `${order.order_no} · ${farm} · ${name}`
}

function diffLine(field: string, excel: string, orderValue: string) {
  return `${field}: 엑셀「${excel}」 ≠ 「${orderValue || '없음'}」`
}

/** 엑셀 한 줄과 주문을 비교해 점수·일치 사유·차이점을 만든다. */
export function compareDeliveryMatch(row: DeliveryStatusRow, order: OrderRow) {
  let score = 0
  const reasons: string[] = []
  const diffs: string[] = []
  const outbound = row.outboundNo.trim()
  const memo = row.memo.trim()
  const orderNo = order.order_no.trim()
  const excelOrderKey = outbound || memo

  if (outbound && (outbound === orderNo || outbound.toUpperCase() === orderNo.toUpperCase())) {
    score += 100
    reasons.push('출고번호=주문번호')
  } else if (outbound && outbound.toUpperCase().includes(orderNo.toUpperCase())) {
    score += 80
    reasons.push('출고번호에 주문번호')
    diffs.push(diffLine('주문번호', outbound, orderNo))
  } else if (memo && (memo === orderNo || memo.toUpperCase().includes(orderNo.toUpperCase()))) {
    score += 90
    reasons.push('메모=주문번호')
    if (memo.toUpperCase() !== orderNo.toUpperCase()) diffs.push(diffLine('주문번호(메모)', memo, orderNo))
  } else if (excelOrderKey) {
    diffs.push(diffLine('주문번호', excelOrderKey, orderNo))
  }

  const orderPhone = order.recipient_phone ?? ''
  if (row.recipientPhone) {
    if (matchesPhoneMask(orderPhone, row.recipientPhone)) {
      score += 40
      reasons.push('연락처')
    } else {
      diffs.push(diffLine('연락처', row.recipientPhone, orderPhone || '없음'))
    }
  }

  const orderName = order.recipient_name ?? ''
  if (row.recipientName) {
    if (matchesMasked(orderName, row.recipientName)) {
      score += 30
      reasons.push('받는분')
    } else {
      diffs.push(diffLine('받는분', row.recipientName, orderName || '없음'))
    }
  }

  const zip = (row.zonecode || '').replace(/\D/g, '')
  const orderZip = (order.zonecode || '').replace(/\D/g, '')
  if (zip) {
    if (orderZip && zip === orderZip) {
      score += 25
      reasons.push('우편번호')
    } else {
      diffs.push(diffLine('우편번호', row.zonecode.trim() || zip, order.zonecode || '없음'))
    }
  }

  if (row.address) {
    const excelAddr = normalizeAddress(row.address)
    const orderAddr = normalizeAddress(order.address || '')
    const full = normalizeAddress(fullAddress(order.address, order.address_detail))
    const orderAddrLabel = fullAddress(order.address, order.address_detail) || order.address || '없음'
    if (excelAddr && (orderAddr === excelAddr || full.startsWith(excelAddr) || excelAddr.startsWith(orderAddr))) {
      score += 25
      reasons.push('주소')
    } else if (excelAddr && orderAddr && (full.includes(excelAddr) || excelAddr.includes(orderAddr))) {
      score += 15
      reasons.push('주소유사')
      diffs.push(diffLine('주소', row.address, orderAddrLabel))
    } else {
      diffs.push(diffLine('주소', row.address, orderAddrLabel))
    }
  }

  if (row.productName) {
    const excelProduct = row.productName.replace(/\s+/g, '')
    const names = productNames(order)
    const hit = names.some((name) => {
      const n = name.replace(/\s+/g, '')
      return n === excelProduct || n.includes(excelProduct) || excelProduct.includes(n)
    })
    if (hit) {
      score += 15
      reasons.push('품목')
    } else {
      diffs.push(diffLine('품목', row.productName, names.join(', ') || '없음'))
    }
  }

  const farmName = unwrapFarm(order.farms).name
  if (outbound && farmName && outbound.replace(/\s+/g, '') === farmName.replace(/\s+/g, '')) {
    score += 3
    reasons.push('농가명')
  }

  return { score, reasons, diffs }
}

/**
 * CJ 배송현황 세부내역(2행 헤더) 또는 운송장번호 열이 있는 단순 표를 읽는다.
 */
export async function parseDeliveryStatusExcel(file: ArrayBuffer): Promise<DeliveryStatusRow[]> {
  const ExcelJS = await import('exceljs')
  const Workbook = ExcelJS.Workbook ?? (ExcelJS as unknown as { default: { Workbook: typeof ExcelJS.Workbook } }).default.Workbook
  const workbook = new Workbook()
  await workbook.xlsx.load(file)
  const sheet = workbook.worksheets[0]
  if (!sheet) throw new Error('엑셀에 시트가 없습니다.')

  const rows: string[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = []
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      values[col - 1] = cellText(cell.value)
    })
    // sparse 배열을 빈 칸으로 채운다
    for (let i = 0; i < values.length; i += 1) {
      if (values[i] == null) values[i] = ''
    }
    if (values.some((v) => v !== '')) rows.push(values)
  })

  let headerIndex = rows.findIndex((r) => r.some((c) => normalizeHeader(c) === '운송장번호'))
  if (headerIndex < 0) throw new Error('운송장번호 열을 찾지 못했습니다. CJ 배송현황 세부내역 엑셀인지 확인해주세요.')

  const header = rows[headerIndex]
  const sub = rows[headerIndex + 1]
  const hasSub =
    Boolean(sub) &&
    sub.some((c) => c === '이름' || c === '주소' || c === '휴대폰' || c === '연락처')

  function findCol(names: string[], from = 0, to = header.length) {
    const want = names.map(normalizeHeader)
    for (let i = from; i < Math.min(to, header.length); i += 1) {
      if (want.includes(normalizeHeader(header[i] ?? ''))) return i
    }
    return -1
  }

  const trackingCol = findCol(['운송장번호'])
  const outboundCol = findCol(['고객출고번호', '출고번호', '고객주문번호', '주문번호'])
  const productCol = findCol(['품목명', '품명'])
  const memoCol = findCol(['메모1', '메모'])

  // 수하인 블록: 1행 '수하인' 병합 아래 2행 이름·연락처·우편번호·주소
  let recipientNameCol = -1
  let recipientPhoneCol = -1
  let zonecodeCol = -1
  let addressCol = -1

  if (hasSub) {
    const suhaInStart = header.findIndex((c) => c === '수하인')
    const suhaInEnd =
      suhaInStart >= 0
        ? (() => {
            let end = suhaInStart
            while (end + 1 < header.length && header[end + 1] === '수하인') end += 1
            return end + 1
          })()
        : sub.length

    const from = suhaInStart >= 0 ? suhaInStart : 0
    const to = suhaInStart >= 0 ? suhaInEnd : sub.length
    for (let i = from; i < to; i += 1) {
      const label = sub[i] ?? ''
      if (label === '이름' && recipientNameCol < 0) recipientNameCol = i
      else if ((label === '연락처' || label === '휴대폰') && recipientPhoneCol < 0) recipientPhoneCol = i
      else if (label === '우편번호' && zonecodeCol < 0) zonecodeCol = i
      else if (label === '주소' && addressCol < 0) addressCol = i
    }
  }

  if (recipientNameCol < 0) recipientNameCol = findCol(['받는분', '수하인', '수령인', '받는분성명'])
  if (recipientPhoneCol < 0) recipientPhoneCol = findCol(['받는분전화번호', '수하인연락처', '전화번호', '휴대폰'])
  if (zonecodeCol < 0) zonecodeCol = findCol(['우편번호', '받는분우편번호'])
  if (addressCol < 0) addressCol = findCol(['주소', '받는분주소', '수하인주소'])

  const dataStart = headerIndex + (hasSub ? 2 : 1)
  const out: DeliveryStatusRow[] = []
  const seen = new Set<string>()

  for (let i = dataStart; i < rows.length; i += 1) {
    const line = rows[i]
    const trackingNumber = digitsOnly(line[trackingCol] ?? '')
    if (!/^\d{9,14}$/.test(trackingNumber)) continue
    if (seen.has(trackingNumber)) continue
    seen.add(trackingNumber)

    out.push({
      rowIndex: i + 1,
      trackingNumber,
      outboundNo: outboundCol >= 0 ? (line[outboundCol] ?? '') : '',
      productName: productCol >= 0 ? (line[productCol] ?? '') : '',
      recipientName: recipientNameCol >= 0 ? (line[recipientNameCol] ?? '') : '',
      recipientPhone: recipientPhoneCol >= 0 ? (line[recipientPhoneCol] ?? '') : '',
      zonecode: zonecodeCol >= 0 ? (line[zonecodeCol] ?? '') : '',
      address: addressCol >= 0 ? (line[addressCol] ?? '') : '',
      memo: memoCol >= 0 ? (line[memoCol] ?? '') : '',
    })
  }

  if (out.length === 0) throw new Error('운송장번호가 있는 행이 없습니다.')
  return out
}

const HIGH_SCORE = 70
const LOW_SCORE = 40
const AMBIGUOUS_GAP = 8

/** 엑셀 행과 등록 가능 주문을 맞춰 검수 표를 만든다. */
export function matchDeliveryStatusRows(
  rows: DeliveryStatusRow[],
  orders: OrderRow[],
): MatchedDeliveryRow[] {
  type Scored = { rowIndex: number; orderId: string; score: number; reasons: string[]; candidate: MatchCandidate }

  const allScored: Scored[] = []
  for (const row of rows) {
    for (const order of orders) {
      const { score, reasons, diffs } = compareDeliveryMatch(row, order)
      if (score < LOW_SCORE) continue
      allScored.push({
        rowIndex: row.rowIndex,
        orderId: order.id,
        score,
        reasons,
        candidate: {
          orderId: order.id,
          orderNo: order.order_no,
          label: orderLabel(order),
          score,
          reasons,
          diffs,
          existingTracking: liveTrackingNumbers(order),
        },
      })
    }
  }

  const byRow = new Map<number, MatchCandidate[]>()
  for (const row of rows) byRow.set(row.rowIndex, [])
  for (const item of allScored) {
    byRow.get(item.rowIndex)!.push(item.candidate)
  }
  for (const list of byRow.values()) {
    list.sort((a, b) => b.score - a.score || a.orderNo.localeCompare(b.orderNo))
  }

  // 점수 높은 쌍부터 행마다 하나씩 배정. 한 주문에 송장이 여럿일 수 있어서(다중 송장)
  // 주문은 독점하지 않는다 — 같은 주문에 두 번째 운송장 행도 붙는다. 행(=송장번호)은 한 주문에만.
  const assignedRow = new Map<number, string>()
  const ranked = [...allScored].sort((a, b) => b.score - a.score || a.rowIndex - b.rowIndex)
  for (const item of ranked) {
    if (assignedRow.has(item.rowIndex)) continue
    const list = byRow.get(item.rowIndex) ?? []
    const best = list[0]
    const second = list[1]
    if (!best || best.orderId !== item.orderId) continue
    if (second && best.score - second.score < AMBIGUOUS_GAP && best.score < 100) continue
    assignedRow.set(item.rowIndex, item.orderId)
  }

  return rows.map((row) => {
    const candidates = byRow.get(row.rowIndex) ?? []
    const matchedOrderId = assignedRow.get(row.rowIndex) ?? null
    const best = candidates[0]
    const second = candidates[1]
    let confidence: MatchConfidence = 'none'
    if (matchedOrderId && best) {
      const byOrderNo = best.reasons.some((r) => r.includes('주문번호'))
      if (byOrderNo) confidence = 'exact'
      else if (best.score >= HIGH_SCORE) confidence = 'high'
      else confidence = 'low'
    } else if (best && second && best.score - second.score < AMBIGUOUS_GAP) {
      confidence = 'ambiguous'
    } else if (best) {
      // 후보만 있고 독점 배정이 안 된 경우(충돌·동점)
      confidence = 'ambiguous'
    }

    // 이미 그 주문에 등록된 번호면 다시 등록하지 않게 기본 선택에서 뺀다.
    const already = Boolean(
      matchedOrderId && candidates.find((c) => c.orderId === matchedOrderId)?.existingTracking.includes(row.trackingNumber),
    )
    return {
      ...row,
      candidates,
      matchedOrderId,
      confidence,
      selected: Boolean(matchedOrderId) && !already,
    }
  })
}
