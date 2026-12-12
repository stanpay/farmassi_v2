import { CARRIER_NAME, DEFAULT_CARRIER_ID } from '../carriers'
import { downloadKpostParcelExcel } from '../kpostParcelExcel'
import type { OrderRow } from '../orders'
import { downloadHanjinParcelExcel } from './hanjin'
import type { ParcelFarm } from './types'

export type { ParcelFarm } from './types'

type Exporter = (orders: OrderRow[], farm: ParcelFarm) => Promise<void>

/** 택배사별 접수 엑셀. 양식을 추가하면 carriers.ts 의 FARM_CARRIERS 에도 넣는다. */
const EXPORTERS: Record<string, Exporter> = {
  'kr.epost': (orders, farm) => downloadKpostParcelExcel(orders, farm.name),
  'kr.hanjin': downloadHanjinParcelExcel,
}

/** 농가 기본 택배사의 접수 양식으로 엑셀을 내려받는다. 양식이 없으면 다른 양식으로 대신하지 않고 막는다. */
export async function downloadParcelExcel(orders: OrderRow[], farm: ParcelFarm) {
  const carrierId = farm.carrier_id || DEFAULT_CARRIER_ID
  const exporter = EXPORTERS[carrierId]
  if (!exporter) {
    throw new Error(`${CARRIER_NAME[carrierId] ?? '이 택배사'} 엑셀 양식은 아직 준비 중입니다.`)
  }
  await exporter(orders, farm)
}
