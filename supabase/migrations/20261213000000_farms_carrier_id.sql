-- 농가 기본 택배사. 송장 엑셀을 이 택배사의 접수 양식으로 만든다.
--
-- id 는 Delivery Tracker carrierId 이며 src/lib/carriers.ts,
-- server-py/app/shared/delivery_tracker.py 의 CARRIERS 와 같다.
-- 주문마다 실제로 보낸 택배사는 shipments.carrier_id 에 따로 있다.
--
-- 기본값이 우체국이라 기존 농가의 엑셀은 그대로다. 화면 코드보다 먼저 적용한다.

alter table public.farms
  add column if not exists carrier_id text not null default 'kr.epost';

alter table public.farms
  drop constraint if exists farms_carrier_id_check;
alter table public.farms
  add constraint farms_carrier_id_check
  check (carrier_id in ('kr.epost', 'kr.cjlogistics', 'kr.hanjin', 'kr.coupangls'));
