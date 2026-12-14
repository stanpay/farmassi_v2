import { Link } from 'react-router-dom'
import { useLoginSheet } from '../auth/LoginSheet'
import { useAuth } from '../../lib/auth'

/** 소비자 화면 헤더: 로그인 시 마이페이지·로그아웃, 관리자만 관리자 페이지 */
export function ConsumerAuthLinks({ hideAdmin = false }: { hideAdmin?: boolean } = {}) {
  const { user, isAdmin, signOut } = useAuth()
  const { openLogin } = useLoginSheet()

  return (
    <div className="flex items-center gap-3">
      {isAdmin && !hideAdmin ? (
        <Link to="/admin/farms" className="text-sm font-medium text-muted hover:text-gray-900">
          관리자 페이지
        </Link>
      ) : null}
      {user ? (
        <>
          <Link to="/me" className="text-sm font-medium text-primary">
            마이페이지
          </Link>
          <button type="button" onClick={() => void signOut()} className="text-sm text-muted">
            로그아웃
          </button>
        </>
      ) : (
        <button type="button" onClick={() => openLogin()} className="text-sm font-semibold text-primary">
          로그인
        </button>
      )}
    </div>
  )
}
