-- 운영 DB에 직접 적용: psql -d farmassi -f server/db/007_orders_depositor_phone.sql
-- (Datagrip jpark_ro 로는 DDL 불가)

alter table public.orders
  add column if not exists depositor_phone text;

comment on column public.orders.depositor_phone is
  '손님이 적은 입금자 연락처. 주문완료 알림톡 수신에 우선 쓴다.';

update public.orders
   set depositor_phone = sender_phone
 where depositor_phone is null
   and sender_phone is not null;
