-- 메인(/) 농가 목록 노출 순서.
alter table public.farms
  add column if not exists list_sort_order integer not null default 0;

with ranked as (
  select id, row_number() over (order by name, created_at) - 1 as ord
  from public.farms
)
update public.farms f
set list_sort_order = ranked.ord
from ranked
where f.id = ranked.id
  and f.list_sort_order = 0;

create index if not exists farms_list_sort_order_idx on public.farms (list_sort_order);
