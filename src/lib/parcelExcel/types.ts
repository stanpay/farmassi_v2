import type { Farm } from '../../types/models'

/** 엑셀을 만들 때 쓰는 농가 정보. 보내는 분 칸에 들어간다. */
export type ParcelFarm = Pick<
  Farm,
  'name' | 'carrier_id' | 'phone' | 'mobile_phone' | 'address' | 'address_detail' | 'address_zonecode'
>
