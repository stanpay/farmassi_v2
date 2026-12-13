import { Leaf, LogIn, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../components/layout/Header'
import { SiteFooter } from '../components/layout/SiteFooter'
import { useLoginSheet } from '../components/auth/LoginSheet'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { PageSpinner } from '../components/ui/Feedback'
import { BRAND } from '../config/brand'
import { useAuth } from '../lib/auth'
import { farmDisplayLocation } from '../lib/format'
import { kakaoPixelTrack } from '../lib/kakaoPixel'
import { supabase } from '../lib/supabase'
import { parseLandingBlocks, type Farm } from '../types/models'

function farmLandingImage(farm: Farm): string | null {
  return parseLandingBlocks(farm.landing_blocks).find((block) => block.image_url)?.image_url ?? null
}

export function Landing() {
  const { user, signOut } = useAuth()
  const { openLogin } = useLoginSheet()
  const [farms, setFarms] = useState<Farm[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('farms')
      // is_listed=false 인 농가는 목록에 안 띄운다. 주소로는 그대로 들어갈 수 있다.
      .select('*')
      .eq('is_active', true)
      .eq('is_listed', true)
      .order('list_sort_order')
      .order('name')
      .then(async ({ data, error }) => {
        let rows = (data as Farm[]) ?? []
        if (error) {
          const fallback = await supabase
            .from('farms')
            .select('*')
            .eq('is_active', true)
            .eq('is_listed', true)
            .order('name')
          rows = (fallback.data as Farm[]) ?? []
        }
        setFarms(
          rows
            .map((farm) => ({ ...farm, landing_blocks: parseLandingBlocks(farm.landing_blocks) }))
            .sort((a, b) => {
              const ao = a.list_sort_order ?? Number.MAX_SAFE_INTEGER
              const bo = b.list_sort_order ?? Number.MAX_SAFE_INTEGER
              if (ao !== bo) return ao - bo
              return a.name.localeCompare(b.name, 'ko')
            }),
        )
        setLoading(false)
      })
  }, [])

  const filteredFarms = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return farms
    return farms.filter((farm) => {
      const haystack = [farm.name, farm.location, farm.address, farm.address_detail, farm.product_summary]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [farms, query])

  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col">
        <Header
          title={BRAND.serviceName}
          subtitle={BRAND.tagline}
          rightElement={
            user ? (
              <button type="button" onClick={() => void signOut()} className="text-sm text-muted">
                로그아웃
              </button>
            ) : (
              <button type="button" onClick={() => openLogin()} className="text-sm font-semibold text-primary">
                로그인
              </button>
            )
          }
        />
        <div className="flex-1 px-4 py-6 md:px-6 max-w-5xl mx-auto w-full space-y-6">
        <div className="rounded-2xl bg-primary p-6 text-white">
          <div className="flex items-center gap-2 mb-2">
            <Leaf className="h-5 w-5" />
            <span className="text-sm text-white/80">{BRAND.serviceNameEn}</span>
          </div>
          <h2 className="text-2xl font-bold">농가에서 바로, 신선한 직송</h2>
          <p className="mt-2 text-sm text-white/80">
            농가별 주문 페이지에서 상품을 담고, 안내된 계좌로 입금하면 농가가 배송을 준비합니다.
          </p>
        </div>

        {user ? null : (
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => openLogin()} className="w-full text-left">
            <Card className="h-full">
              <LogIn className="h-5 w-5 text-primary" />
              <p className="mt-2 font-semibold">카카오 로그인</p>
              <p className="mt-1 text-sm text-muted">주문자 · 농가 공통</p>
            </Card>
          </button>
        </div>
        )}

        <section>
          <h3 className="mb-3 font-bold text-gray-900">주문할 농가</h3>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="농가명, 지역, 품목"
              aria-label="농가 검색"
              className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-4 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          {loading ? (
            <PageSpinner />
          ) : farms.length === 0 ? (
            <Card>
              <p className="text-sm text-muted">아직 공개된 농가가 없습니다.</p>
            </Card>
          ) : filteredFarms.length === 0 ? (
            <Card>
              <p className="text-sm text-muted">검색 결과가 없습니다.</p>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredFarms.map((farm) => {
                const imageUrl = farmLandingImage(farm)
                return (
                  <Card key={farm.id} className={imageUrl ? 'overflow-hidden p-0' : ''}>
                    {imageUrl ? (
                      <div className="aspect-[16/9]">
                        <img
                          src={imageUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    ) : null}
                    <div className={imageUrl ? 'p-4' : ''}>
                      <p className="font-bold text-gray-900">{farm.name}</p>
                      <p className="mt-1 text-sm text-muted">{farmDisplayLocation(farm, '지역 미등록')}</p>
                      {farm.product_summary && (
                        <p className="mt-1 text-sm text-gray-700">{farm.product_summary}</p>
                      )}
                      <Link
                        to={`/farm/${farm.slug}/landingpage`}
                        onClick={() => kakaoPixelTrack('cta_view_farm')}
                      >
                        <Button className="mt-4" fullWidth>
                          보러가기
                        </Button>
                      </Link>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </section>
        </div>
      </div>
      <SiteFooter />
    </div>
  )
}
