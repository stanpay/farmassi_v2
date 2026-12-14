-- 입금자 연락처. 주문완료 알림톡은 보내는 분이 아니라 입금자(주문자)에게 간다.
-- 예전에는 Checkout 이 입금자 전화를 sender_phone 에 넣고 있었다.

alter table public.orders
  add column if not exists depositor_phone text;

comment on column public.orders.depositor_phone is
  '손님이 적은 입금자 연락처. 주문완료 알림톡 수신에 우선 쓴다.';

update public.orders
   set depositor_phone = sender_phone
 where depositor_phone is null
   and sender_phone is not null;
