-- 주문당 다중 송장 + 상품 매핑 + 송장 단위 알림톡 (기획: 디스코드 #팜어시 2026-12-16 message.txt)
--
-- 한 주문을 여러 상자(송장)로 보낼 수 있다. 어느 송장에 어느 주문 상품이 몇 개 들었는지를
-- shipment_items 에 둔다. 같은 주문 상품을 여러 송장에 나눠 담을 수 있다(수량 분할).
-- 알림톡(배송시작·배송완료)은 송장마다 나가므로 기록에 shipment_id 를 남긴다.

create table if not exists public.shipment_items (
  id            uuid primary key default gen_random_uuid(),
  shipment_id   uuid not null references public.shipments(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  quantity      integer not null check (quantity > 0),
  created_at    timestamptz not null default now(),
  unique (shipment_id, order_item_id)
);
create index if not exists shipment_items_order_item_idx on public.shipment_items (order_item_id);

-- 수량 무결성: 한 주문 상품을 살아 있는(취소 아닌) 송장들에 담은 수량의 합은 주문 수량을 넘지 못한다.
-- 앱(register-tracking)이 먼저 막고, DB 는 동시에 두 번 등록하는 경우까지 막는다.
create or replace function private.check_shipment_item_quantity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ordered integer;
  packed  integer;
begin
  -- 같은 주문 상품을 동시에 배정하는 다른 트랜잭션을 기다리게 한다.
  select quantity into ordered from public.order_items where id = new.order_item_id for update;
  select coalesce(sum(si.quantity), 0) into packed
    from public.shipment_items si
    join public.shipments s on s.id = si.shipment_id
   where si.order_item_id = new.order_item_id
     and s.status <> 'cancelled'
     and si.id <> new.id;
  if exists (select 1 from public.shipments where id = new.shipment_id and status <> 'cancelled') then
    packed := packed + new.quantity;
  end if;
  if packed > ordered then
    raise exception '송장에 담은 수량(%)이 주문 수량(%)보다 많습니다.', packed, ordered
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists shipment_items_quantity on public.shipment_items;
create trigger shipment_items_quantity
  before insert or update of quantity, order_item_id, shipment_id on public.shipment_items
  for each row execute function private.check_shipment_item_quantity();

-- RLS: shipments 와 같다. 쓰기는 슈퍼어드민(서버는 service_role 로 우회), 읽기는 슈퍼어드민·그 농가 멤버.
alter table public.shipment_items enable row level security;
drop policy if exists shipment_items_admin_write on public.shipment_items;
create policy shipment_items_admin_write on public.shipment_items
  using (private.is_admin()) with check (private.is_admin());
drop policy if exists shipment_items_select on public.shipment_items;
create policy shipment_items_select on public.shipment_items for select
  using (private.is_admin() or exists (
    select 1 from public.shipments s join public.orders o on o.id = s.order_id
     where s.id = shipment_items.shipment_id and private.is_farm_member(o.farm_id)));
grant select, insert, update, delete on public.shipment_items to authenticated, service_role;

-- 알림톡 기록: 어느 송장의 알림인지. 주문 단위(주문완료·회원가입)는 null.
alter table public.alimtalk_logs
  add column if not exists shipment_id uuid references public.shipments(id) on delete set null;
create index if not exists alimtalk_logs_shipment_idx
  on public.alimtalk_logs (shipment_id, kind) where sent;

-- 백필 1: 살아 있는 송장이 하나뿐인 주문은 그 주문의 상품 전부를 그 송장에 담은 것으로 본다.
insert into public.shipment_items (shipment_id, order_item_id, quantity)
select s.id, oi.id, oi.quantity
  from public.shipments s
  join public.order_items oi on oi.order_id = s.order_id
 where s.status <> 'cancelled'
   and (select count(*) from public.shipments x
         where x.order_id = s.order_id and x.status <> 'cancelled') = 1
   and not exists (select 1 from public.shipment_items si where si.order_item_id = oi.id)
on conflict (shipment_id, order_item_id) do nothing;

-- 백필 2 (기획서와 다름 — 검토 요청): 이미 나간 배송시작·배송완료 알림톡 기록에 그 주문의 하나뿐인 송장을 붙인다.
-- 비워 두면 송장 단위 중복 확인이 예전 발송을 못 보고, 배송완료 같은 알림이 한 번 더 나갈 수 있다.
update public.alimtalk_logs l
   set shipment_id = (select s.id from public.shipments s
                       where s.order_id = l.order_id and s.status <> 'cancelled')
 where l.shipment_id is null
   and l.kind in ('tracking', 'delivered')
   and l.order_id is not null
   and (select count(*) from public.shipments s
         where s.order_id = l.order_id and s.status <> 'cancelled') = 1;
