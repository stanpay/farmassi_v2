import { fail, ok, type FnHandler } from './types.ts'

/**
 * 회원 탈퇴.
 *
 * 주문·입금확인 이력은 농가 업무에 남기고 계정 연결만 끊는다.
 * 농가 소유자는 소유권 이전 없이 탈퇴할 수 없다.
 */
export const deleteAccount: FnHandler = async ({ userId, admin }) => {
  if (!userId) return fail('로그인이 필요합니다.', 401)

  const profile = await admin.query<{ role: string }>(
    `select role from public.profiles where id = $1`,
    [userId],
  )
  if (!profile.rows[0]) return fail('계정을 찾을 수 없습니다.', 404)
  if (profile.rows[0].role === 'super_admin') {
    return fail('관리자 계정은 이 경로로 탈퇴할 수 없습니다.', 403)
  }

  const owned = await admin.query(
    `select id from public.farms where owner_user_id = $1 limit 1`,
    [userId],
  )
  if (owned.rows[0]) {
    return fail('소유 중인 농가가 있어 탈퇴할 수 없습니다. 관리자에게 문의해 주세요.', 403)
  }

  // NO ACTION FK — 주문/리뷰 기록은 남기고 참조만 해제
  await admin.query(`update public.orders set customer_id = null where customer_id = $1`, [userId])
  await admin.query(`update public.orders set created_by = null where created_by = $1`, [userId])
  await admin.query(
    `update public.orders set deposit_confirmed_by = null where deposit_confirmed_by = $1`,
    [userId],
  )
  await admin.query(
    `update public.farm_applications set reviewed_by = null where reviewed_by = $1`,
    [userId],
  )

  // profiles / identities / farm_members / notifications / saved_addresses / push_subscriptions 등 cascade
  await admin.query(`delete from auth.users where id = $1`, [userId])

  return ok({ deleted: true })
}
