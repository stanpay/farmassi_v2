/**
 * 송장 직접 등록에서 고르는 택배사. id 는 Delivery Tracker carrierId 이며
 * 서버 shared/delivery_tracker.py CARRIERS 와 같아야 한다.
 */
export const CARRIERS = [
  { id: 'kr.epost', name: '우체국택배' },
  { id: 'kr.cjlogistics', name: 'CJ대한통운' },
  { id: 'kr.hanjin', name: '한진택배' },
  { id: 'kr.coupangls', name: '쿠팡' },
] as const

/** 농가 기본 택배사로 고를 수 있는 것. 접수 엑셀 양식이 있는 택배사만 둔다 (lib/parcelExcel). */
export const FARM_CARRIERS = CARRIERS.filter((c) => c.id === 'kr.epost' || c.id === 'kr.hanjin')

export const DEFAULT_CARRIER_ID = 'kr.epost'

export const CARRIER_NAME: Record<string, string> = Object.fromEntries(CARRIERS.map((c) => [c.id, c.name]))
