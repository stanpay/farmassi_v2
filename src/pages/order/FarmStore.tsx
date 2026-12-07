import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Header } from '../../components/layout/Header'
import { SiteFooter } from '../../components/layout/SiteFooter'
import { useLoginSheet } from '../../components/auth/LoginSheet'
import { FarmInquiryButtons } from '../../components/shared/KakaoChannelButton'
import { ProductCard } from '../../components/shared/ProductCard'
import { ShippingScheduleNotice } from '../../components/shared/ShippingScheduleNotice'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageSpinner } from '../../components/ui/Feedback'
import { getCart, setCart, type CartItem } from '../../lib/cart'
import { farmDisplayLocation, formatPrice, kakaoChannelHref } from '../../lib/format'
import { invokeFunction } from '../../lib/functions'
import {
  emptyTodayQty,
  isQtyVolumeExceeded,
  QTY_VOLUME_WARNING,
  type TodayQty,
} from '../../lib/qtyLimits'
import { useAuth } from '../../lib/auth'
import {
  DEMO_FARM,
  DEMO_ORDER_CREATE_PATH,
  DEMO_PRODUCTS,
  isOrderCreateDemoConfigured,
} from '../../lib/demoOrderCreate'
import { kakaoPixelTrack } from '../../lib/kakaoPixel'
import { supabase } from '../../lib/supabase'
import { isProductOrderable, type Farm, type Product } from '../../types/models'

export function FarmStore({ forceDemo = false }: { forceDemo?: boolean } = {}) {
  const { farmSlug: paramSlug = '' } = useParams()
  const demoMode = forceDemo || (paramSlug === DEMO_FARM.slug && isOrderCreateDemoConfigured())
  const farmSlug = demoMode ? DEMO_FARM.slug : paramSlug
  const navigate = useNavigate()
  const { user, isAdmin } = useAuth()
  const { openLogin } = useLoginSheet()
  const [farm, setFarm] = useState<Farm | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [cart, setCartState] = useState<CartItem[]>([])
  const [todayQty, setTodayQty] = useState<TodayQty>(emptyTodayQty())
  const [volumeDialogOpen, setVolumeDialogOpen] = useState(false)
  const [demoCheckoutOpen, setDemoCheckoutOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setCartState(getCart(farmSlug))
    async function load() {
      if (demoMode) {
        setFarm(DEMO_FARM)
        // 상품 관리(ProductManager)와 같은 farm_id 목록을 쓴다. 비면 fixture.
        const { data: productRows } = await supabase
          .from('products')
          .select('*')
          .eq('farm_id', DEMO_FARM.id)
          .order('sort_order')
        const fromDb = ((productRows as Product[]) ?? []).filter(isProductOrderable)
        setProducts(fromDb.length > 0 ? fromDb : DEMO_PRODUCTS.filter(isProductOrderable))
        setTodayQty(emptyTodayQty())
        setLoading(false)
        return
      }
      // 비활성 농가도 화면은 열어 준다. 주문만 막는다(아래 orderingClosed).
      const { data: farmRow } = await supabase.from('farms').select('*').eq('slug', farmSlug).maybeSingle()
      if (!farmRow) {
        setFarm(null)
        setLoading(false)
        return
      }
      const farmData = farmRow as Farm
      setFarm(farmData)
      const [{ data: productRows }, qty] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('farm_id', farmData.id)
          .eq('is_active', true)
          .order('sort_order'),
        invokeFunction<TodayQty>('farm-today-qty', { farmId: farmData.id }).catch(() => emptyTodayQty()),
      ])
      setProducts((productRows as Product[]) ?? [])
      setTodayQty(qty)
      setLoading(false)
    }
    void load()
  }, [farmSlug, demoMode])

  // 비활성 농가만 담기·주문을 막는다. 배송 일시정지 중에도 주문은 받는다 —
  // 예상 배송일이 정지 이후로 미뤄져 표시될 뿐이다.
  const orderingClosed = Boolean(farm && !farm.is_active)

  const qtyById = useMemo(() => Object.fromEntries(cart.map((item) => [item.productId, item.quantity])), [cart])
  const selected = products.filter((product) => isProductOrderable(product) && (qtyById[product.id] ?? 0) > 0)
  const selectedCount = selected.reduce((sum, product) => sum + (qtyById[product.id] ?? 0), 0)
  const total = selected.reduce((sum, product) => sum + product.price * (qtyById[product.id] ?? 0), 0)

  const volumeWarning = Boolean(
    farm &&
      isQtyVolumeExceeded({
        farm,
        products,
        cart,
        today: todayQty,
      }),
  )

  function updateQty(productId: string, quantity: number) {
    const product = products.find((item) => item.id === productId)
    if (product && !isProductOrderable(product)) return
    const next = cart.filter((item) => item.productId !== productId)
    if (quantity > 0) next.push({ productId, quantity })
    setCart(farmSlug, next)
    setCartState(next)
  }

  function goCheckout() {
    kakaoPixelTrack('cta_order_store')
    if (demoMode) {
      setDemoCheckoutOpen(true)
      return
    }
    const path = `/farm/${farmSlug}/checkout`
    if (user) navigate(path)
    else openLogin({ next: path })
  }

  const kakaoHref = kakaoChannelHref(farm?.kakao_channel_url)
  const hasInquiry = Boolean(kakaoHref || farm?.phone?.trim() || farm?.mobile_phone?.trim())

  if (loading) return <PageSpinner />
  if (!farm) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-muted">
        농가를 찾을 수 없습니다
      </div>
    )
  }

  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col">
        <Header
          title={farm.name}
          subtitle={farmDisplayLocation(farm, BRAND_SUB)}
          copyableSubtitle={Boolean(farm.address?.trim())}
          showBack
          backTo={demoMode ? `${DEMO_ORDER_CREATE_PATH}/delivery` : `/farm/${farmSlug}/landingpage`}
          rightElement={
            <div className="flex items-center gap-3">
              {demoMode ? (
                <Link
                  to={`${DEMO_ORDER_CREATE_PATH}/delivery`}
                  className="text-sm font-medium text-primary"
                >
                  농가 관리 데모
                </Link>
              ) : null}
              {isAdmin && !demoMode ? (
                <Link to="/admin/farms" className="text-sm font-medium text-muted hover:text-gray-900">
                  관리자 페이지
                </Link>
              ) : null}
              {!demoMode ? (
                <button
                  type="button"
                  className="text-sm font-medium text-primary"
                  onClick={() => {
                    if (user) navigate('/me/orders')
                    else openLogin({ next: '/me/orders' })
                  }}
                >
                  내 주문
                </button>
              ) : null}
            </div>
          }
        />
        <div className="flex-1 px-4 py-4 md:px-6 max-w-5xl mx-auto w-full space-y-4">
          {demoMode ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              소비자용 스토어 데모입니다. 상품을 담아 볼 수 있고, 결제·실주문은 진행되지 않습니다.
            </p>
          ) : null}
          {hasInquiry ? (
            <FarmInquiryButtons
              kakaoChannelUrl={farm.kakao_channel_url}
              phone={farm.phone}
              mobilePhone={farm.mobile_phone}
            />
          ) : (farm.description || farm.product_summary) ? (
            <Card>
              <p className="text-sm text-gray-700">{farm.description || farm.product_summary}</p>
            </Card>
          ) : null}
          <ShippingScheduleNotice
            days={farm.delivery_days}
            farmId={farm.id}
            volumeWarning={volumeWarning}
            volumeWarningMessage={QTY_VOLUME_WARNING}
          />
          {products.length === 0 ? (
            <p className="text-center text-muted py-10">판매 중인 상품이 없습니다</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  quantity={qtyById[product.id] ?? 0}
                  onChangeQuantity={orderingClosed ? undefined : (qty) => updateQty(product.id, qty)}
                />
              ))}
            </div>
          )}
        </div>
        {orderingClosed && (
          <div className="mx-4 mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-900">지금은 주문을 받지 않습니다</p>
            <p className="mt-1 text-xs text-amber-800">
              상품과 농가 정보는 그대로 보실 수 있습니다. 주문은 잠시 멈춰 있습니다.
            </p>
          </div>
        )}
      </div>
      <SiteFooter className={selectedCount > 0 && !orderingClosed ? 'pb-28' : ''} />
      {!orderingClosed && selectedCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 border-t border-gray-100 bg-white p-4">
          <div className="max-w-5xl mx-auto flex items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-muted">{selectedCount}개 선택</p>
              <p className="font-bold text-primary">{formatPrice(total)}</p>
            </div>
            <Button
              size="lg"
              onClick={() => {
                if (volumeWarning) setVolumeDialogOpen(true)
                else goCheckout()
              }}
            >
              주문하기
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={volumeDialogOpen}
        title="배송 일정 확인"
        description={QTY_VOLUME_WARNING}
        confirmLabel="확인하고 주문하기"
        onCancel={() => setVolumeDialogOpen(false)}
        onConfirm={() => {
          setVolumeDialogOpen(false)
          goCheckout()
        }}
      />
      <ConfirmDialog
        open={demoCheckoutOpen}
        title="데모 스토어"
        description="데모에서는 결제·주문 접수까지 가지 않습니다. 농가 관리 화면에서 송장·주문 흐름을 이어서 볼 수 있습니다."
        confirmLabel="농가 관리 데모로"
        cancelLabel="닫기"
        onCancel={() => setDemoCheckoutOpen(false)}
        onConfirm={() => {
          setDemoCheckoutOpen(false)
          navigate(`${DEMO_ORDER_CREATE_PATH}/delivery`)
        }}
      />
    </div>
  )
}

/** `/demo/store` — 공개 소비자 스토어 데모. */
export function DemoFarmStorePage() {
  if (!isOrderCreateDemoConfigured()) {
    return <Navigate to="/" replace />
  }
  return <FarmStore forceDemo />
}

const BRAND_SUB = '농가 직송'
