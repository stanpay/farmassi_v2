-- 농가 멤버가 자기 농가 알림톡 발송 로그를 읽게 한다.
-- 쓰기는 서버만. 다른 농가 로그는 못 본다. 슈퍼는 기존 alimtalk_logs_admin_select 그대로.

drop policy if exists alimtalk_logs_member_select on public.alimtalk_logs;
create policy alimtalk_logs_member_select on public.alimtalk_logs
  for select using (farm_id is not null and private.is_farm_member(farm_id));
