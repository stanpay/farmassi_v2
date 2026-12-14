import { fullAddress } from '../format'
import { formatParcelPhone, formatZonecode, parcelContents, saveWorkbook } from '../kpostParcelExcel'
import type { OrderRow } from '../orders'
import type { ParcelFarm } from './types'

/**
 * 한진택배 접수 엑셀 (박지훈 2026-12-12 제공 양식).
 *
 * 머리글은 받은 파일 글자 그대로 둔다. '수하인 주소' 가 두 번 나오는데 앞(C열)은 실제로
 * 수하인 전화번호 자리이고, '송하인주소'(G열)도 송하인 전화번호 자리다. 샘플 행이 그렇게 적혀 있다.
 */
const COLUMNS = [
  { header: '출고번호', width: 18.2 },
  { header: '수하인', width: 12.4 },
  { header: '수하인 주소', width: 16 },
  { header: '우편번호', width: 8 },
  { header: '수하인 주소', width: 59.5 },
  { header: '송하인', width: 13.6 },
  { header: '송하인주소', width: 17.6 },
  { header: '우편번호', width: 8 },
  { header: '보내는분총주소', width: 45 },
  { header: '수량', width: 7.4 },
  { header: '품명', width: 24 },
  { header: '특기사항', width: 30 },
  { header: '메모1', width: 10 },
]

/** 수량은 보낼 상자 수. 품목 수량을 더하고, 없으면 1. */
function boxCount(order: OrderRow) {
  const total = (order.order_items ?? []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
  return total > 0 ? total : 1
}

/** 품목이 하나면 이름만(수량은 수량 칸에), 여럿이면 품목별 수량까지 적는다. */
function contents(order: OrderRow) {
  const items = order.order_items ?? []
  return items.length === 1 ? items[0].product_name : parcelContents(order)
}

export function hanjinRow(order: OrderRow, farm: ParcelFarm): (string | number)[] {
  return [
    farm.name, // 샘플이 출고번호 자리에 농가명을 적는다
    order.recipient_name,
    formatParcelPhone(order.recipient_phone),
    formatZonecode(order.zonecode),
    fullAddress(order.address, order.address_detail),
    farm.name,
    formatParcelPhone(farm.mobile_phone || farm.phone || ''),
    formatZonecode(farm.address_zonecode),
    fullAddress(farm.address ?? '', farm.address_detail),
    boxCount(order),
    contents(order),
    order.request_memo ?? '',
    order.order_no, // 배송현황 엑셀 돌아왔을 때 주문 매칭용
  ]
}

export async function downloadHanjinParcelExcel(orders: OrderRow[], farm: ParcelFarm) {
  if (orders.length === 0) throw new Error('다운로드할 주문이 없습니다.')
  if (!farm.address?.trim()) {
    throw new Error('농가 주소가 없어 한진 엑셀을 만들 수 없습니다. 농가 정보에 주소를 먼저 입력해주세요.')
  }

  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  workbook.creator = 'farmassi'
  const sheet = workbook.addWorksheet('Sheet1', { views: [{ state: 'frozen', ySplit: 1 }] })
  sheet.columns = COLUMNS.map(({ width }) => ({ width }))
  sheet.getRow(1).values = COLUMNS.map(({ header }) => header)
  sheet.getRow(1).font = { name: '맑은 고딕', size: 10, bold: true }

  orders.forEach((order, index) => {
    const row = sheet.getRow(index + 2)
    hanjinRow(order, farm).forEach((value, col) => {
      const cell = row.getCell(col + 1)
      cell.value = value
      // 전화번호·우편번호의 앞자리 0 이 사라지지 않게 글자로 둔다. 수량만 숫자다.
      if (typeof value === 'string') cell.numFmt = '@'
    })
  })
  await saveWorkbook(workbook, farm.name, '한진')
}
