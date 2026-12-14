import { useState } from 'react'
import { ChevronRight, MapPin, Package, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Header } from '../../components/layout/Header'
import { SiteFooter } from '../../components/layout/SiteFooter'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useAuth } from '../../lib/auth'
import { invokeFunction } from '../../lib/functions'

const MENU = [
  {
    to: '/me/orders',
    title: '내 주문',
    description: '주문·입금·배송 현황을 확인합니다',
    icon: Package,
  },
  {
    to: '/me/profile',
    title: '내 정보 관리',
    description: '이름·전화번호를 수정합니다',
    icon: UserRound,
  },
  {
    to: '/me/addresses',
    title: '배송지 관리',
    description: '받는 분·주소를 저장하고 관리합니다',
    icon: MapPin,
  },
] as const

export function MyPage() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function handleWithdraw() {
    setPending(true)
    setError('')
    try {
      await invokeFunction('delete-account')
      await signOut()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '탈퇴에 실패했습니다.')
      setWithdrawOpen(false)
      setPending(false)
    }
  }

  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col pb-10">
        <Header
          title="마이페이지"
          subtitle={profile?.display_name || profile?.phone || undefined}
          showBack
          backTo="/"
          rightElement={
            <button type="button" className="text-sm text-muted" onClick={() => void signOut()}>
              로그아웃
            </button>
          }
        />
        <div className="flex-1 px-4 py-4 max-w-lg mx-auto w-full space-y-3">
          {MENU.map((item) => {
            const Icon = item.icon
            return (
              <Link key={item.to} to={item.to} className="block">
                <Card className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-900">{item.title}</p>
                    <p className="text-sm text-muted">{item.description}</p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-gray-300" />
                </Card>
              </Link>
            )
          })}

          <div className="pt-6">
            <Button
              type="button"
              variant="ghost"
              fullWidth
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                setError('')
                setWithdrawOpen(true)
              }}
            >
              회원 탈퇴
            </Button>
            {error ? <p className="mt-2 text-center text-sm text-red-600">{error}</p> : null}
          </div>
        </div>
      </div>
      <SiteFooter />

      <ConfirmDialog
        open={withdrawOpen}
        title="회원 탈퇴"
        description={
          <div className="space-y-2">
            <p>탈퇴하면 로그인 정보와 마이페이지 데이터가 삭제됩니다.</p>
            <p>이미 넣은 주문은 농가에 남으며, 탈퇴 후에는 내 주문 목록에서 볼 수 없습니다.</p>
          </div>
        }
        confirmLabel="탈퇴하기"
        pending={pending}
        onCancel={() => {
          if (pending) return
          setWithdrawOpen(false)
        }}
        onConfirm={() => void handleWithdraw()}
      />
    </div>
  )
}
