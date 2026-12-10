import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { PenLine, Store } from 'lucide-react'
import { AppShell } from '../components/layout/AppShell'
import { PageSpinner } from '../components/ui/Feedback'
import { farmNavItems } from '../config/farmNav'
import type { Farm } from '../types/models'
import { isAutoSmsNative, loadAutoSmsConfig, saveAutoSmsConfig } from './autoSms'
import { parseAutoSmsStored } from './callbackRules'
import {
  DEMO_FARM,
  DEMO_ORDER_CREATE_PATH,
  DEMO_STORE_PATH,
  isOrderCreateDemoMode,
} from './demoOrderCreate'
import { ensureDemoFarmWorkspaceSeed } from './demoFarmOrders'
import { resolveFarmShareText } from './farmShareText'
import { useAuth } from './auth'
import { supabase } from './supabase'

interface FarmWorkspaceValue {
  farm: Farm
  basePath: string
  isAdminView: boolean
  refreshFarm: () => Promise<void>
}

const FarmWorkspaceContext = createContext<FarmWorkspaceValue | null>(null)

export function useFarmWorkspace() {
  const ctx = useContext(FarmWorkspaceContext)
  if (!ctx) throw new Error('useFarmWorkspace는 농가 워크스페이스 안에서만 사용할 수 있습니다.')
  return ctx
}

export function AdminFarmLayout() {
  const { farmId = '' } = useParams()
  const { isAdmin } = useAuth()
  const [farm, setFarm] = useState<Farm | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)

    // 로그인 우회여도 농가 데이터는 DB에서 읽는다. (더미 '초록빛 농장'으로 덮지 않음)
    supabase
      .from('farms')
      .select('*')
      .eq('id', farmId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return
        setFarm((data as Farm) ?? null)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [farmId])

  if (loading) return <PageSpinner />
  if (!farm) return <Navigate to={isAdmin ? '/admin/farms' : '/'} replace />

  return (
    <FarmWorkspaceProvider farm={farm} basePath={`/admin/farms/${farm.id}`} isAdminView={isAdmin}>
      <FarmShell />
    </FarmWorkspaceProvider>
  )
}

/** 공개 `/demo/*` — 농가 어드민 nav + fixture 농가. */
export function DemoFarmLayout() {
  useEffect(() => {
    ensureDemoFarmWorkspaceSeed(DEMO_FARM.id)
  }, [])

  return (
    <FarmWorkspaceProvider
      farm={DEMO_FARM}
      basePath={DEMO_ORDER_CREATE_PATH}
      isAdminView={false}
    >
      <FarmShell />
    </FarmWorkspaceProvider>
  )
}

function FarmWorkspaceProvider({
  farm: farmProp,
  basePath,
  isAdminView,
  children,
}: {
  farm: Farm
  basePath: string
  isAdminView: boolean
  children: ReactNode
}) {
  const [farm, setFarm] = useState(farmProp)

  useEffect(() => {
    setFarm(farmProp)
  }, [farmProp])

  const refreshFarm = useCallback(async () => {
    if (isOrderCreateDemoMode()) {
      setFarm(farmProp)
      return
    }
    const { data } = await supabase.from('farms').select('*').eq('id', farmProp.id).maybeSingle()
    if (data) setFarm(data as Farm)
  }, [farmProp])

  useEffect(() => {
    if (!isAutoSmsNative()) return
    let cancelled = false
    void (async () => {
      const message = resolveFarmShareText(farm)
      const fromDb = parseAutoSmsStored(farm.auto_sms, message)
      const device = await loadAutoSmsConfig(message)
      if (cancelled) return
      await saveAutoSmsConfig({ ...fromDb, master: device.master, message })
    })()
    return () => {
      cancelled = true
    }
    // 객체 참조가 바뀌어도 내용이 같으면 다시 쓰지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- farm 필드 중 문자에 쓰는 것만
  }, [farm.id, farm.share_text, JSON.stringify(farm.auto_sms ?? {})])

  const value = useMemo<FarmWorkspaceValue>(
    () => ({ farm, basePath, isAdminView, refreshFarm }),
    [farm, basePath, isAdminView, refreshFarm],
  )

  return <FarmWorkspaceContext.Provider value={value}>{children}</FarmWorkspaceContext.Provider>
}

function FarmShell() {
  const { farm, basePath, isAdminView } = useFarmWorkspace()
  const location = useLocation()
  const isDemo = basePath === DEMO_ORDER_CREATE_PATH
  const orderCreatePath = `${basePath}/orders/new`
  const onOrderCreate = location.pathname.replace(/\/+$/, '') === orderCreatePath
  let navItems = isAdminView
    ? farmNavItems(basePath).filter((item) => !item.to.endsWith('/settings'))
    : farmNavItems(basePath)
  // 데모는 `/demo` 가 주문 직접작성으로 가므로 대시보드는 `/demo/home`. 스토어는 셸 밖 경로.
  if (isDemo) {
    navItems = [
      ...navItems.map((item) => (item.end ? { ...item, to: `${basePath}/home` } : item)),
      { to: DEMO_STORE_PATH, label: '스토어', icon: Store },
    ]
  }

  return (
    <AppShell
      navItems={navItems}
      roleLabel={isDemo ? '데모 농가' : isAdminView ? `관리자 · ${farm.name}` : '농가'}
      settingsPath={isAdminView ? '/admin/none' : `${basePath}/settings`}
    >
      {isDemo && !onOrderCreate ? (
        <div className="border-b border-primary/20 bg-primary px-4 py-2.5 md:px-6">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-white/90 sm:text-sm">
              카톡 주문을 카드로 변환해 등록해 보세요
            </p>
            <Link
              to={orderCreatePath}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-primary hover:bg-white/95 sm:text-sm"
            >
              <PenLine className="size-3.5" aria-hidden />
              주문 직접작성으로 이동
            </Link>
          </div>
        </div>
      ) : null}
      <Outlet />
    </AppShell>
  )
}

