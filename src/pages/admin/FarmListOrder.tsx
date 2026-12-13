import { GripVertical } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorText, PageSpinner } from '../../components/ui/Feedback'
import { adminNavItems } from '../../config/adminNav'
import { farmDisplayLocation } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { parseLandingBlocks, type Farm } from '../../types/models'

function moveItem<T>(list: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function productLabel(farm: Farm) {
  return farm.product_summary?.trim() || '품목 미등록'
}

function withSortOrder(list: Farm[]) {
  return list.map((farm, index) => ({ ...farm, list_sort_order: index }))
}

function compareByListOrder(a: Farm, b: Farm) {
  const ao = a.list_sort_order ?? Number.MAX_SAFE_INTEGER
  const bo = b.list_sort_order ?? Number.MAX_SAFE_INTEGER
  if (ao !== bo) return ao - bo
  return a.name.localeCompare(b.name, 'ko')
}

function farmLandingImage(farm: Farm): string | null {
  return parseLandingBlocks(farm.landing_blocks).find((block) => block.image_url)?.image_url ?? null
}

/** 현재 농가 순서에서 품목이 처음 등장하는 순서로 칩 목록을 만든다. */
function productOrderFromFarms(farms: Farm[]) {
  const seen = new Set<string>()
  const labels: string[] = []
  for (const farm of farms) {
    const label = productLabel(farm)
    if (seen.has(label)) continue
    seen.add(label)
    labels.push(label)
  }
  return labels
}

/** 품목 블록 순서를 바꾸고, 블록 안 농가 상대 순서는 유지한다. */
function reorderProductBlocks(farms: Farm[], fromLabel: string, toLabel: string) {
  const labels = productOrderFromFarms(farms)
  const from = labels.indexOf(fromLabel)
  const to = labels.indexOf(toLabel)
  if (from < 0 || to < 0 || from === to) return farms
  const nextLabels = moveItem(labels, from, to)
  const byProduct = new Map<string, Farm[]>()
  for (const farm of farms) {
    const label = productLabel(farm)
    const bucket = byProduct.get(label)
    if (bucket) bucket.push(farm)
    else byProduct.set(label, [farm])
  }
  return nextLabels.flatMap((label) => byProduct.get(label) ?? [])
}

export function AdminFarmListOrder() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [productFilter, setProductFilter] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [draggingFarmId, setDraggingFarmId] = useState<string | null>(null)
  const [draggingProduct, setDraggingProduct] = useState<string | null>(null)
  const farmsRef = useRef(farms)
  const dragFarmIdRef = useRef<string | null>(null)
  const dragProductRef = useRef<string | null>(null)
  const productDragMovedRef = useRef(false)
  farmsRef.current = farms

  async function load() {
    setLoading(true)
    setError('')
    const { data, error: loadError } = await supabase
      .from('farms')
      .select('*')
      .eq('is_listed', true)
      .order('list_sort_order')
      .order('name')
    if (loadError) {
      const fallback = await supabase.from('farms').select('*').eq('is_listed', true).order('name')
      if (fallback.error) {
        setError(fallback.error.message)
        setFarms([])
        setLoading(false)
        return
      }
      const rows = ((fallback.data as Farm[]) ?? []).map((farm) => ({
        ...farm,
        landing_blocks: parseLandingBlocks(farm.landing_blocks),
      }))
      setFarms(withSortOrder(rows))
      setLoading(false)
      return
    }
    const rows = ((data as Farm[]) ?? []).map((farm) => ({
      ...farm,
      landing_blocks: parseLandingBlocks(farm.landing_blocks),
    }))
    setFarms(withSortOrder([...rows].sort(compareByListOrder)))
    setLoading(false)
  }

  useEffect(() => {
    void load()
  }, [])

  const productOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const farm of farms) {
      const label = productLabel(farm)
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return productOrderFromFarms(farms).map((label) => ({
      label,
      count: counts.get(label) ?? 0,
    }))
  }, [farms])

  const visibleFarms = useMemo(() => {
    if (!productFilter) return farms
    return farms.filter((farm) => productLabel(farm) === productFilter)
  }, [farms, productFilter])

  async function persistOrder(list: Farm[]) {
    setSaving(true)
    setError('')
    const ordered = withSortOrder(list)
    const results = await Promise.all(
      ordered.map((farm, index) =>
        supabase.from('farms').update({ list_sort_order: index }).eq('id', farm.id),
      ),
    )
    const failed = results.find((result) => result.error)
    if (failed?.error) {
      const message = failed.error.message
      setError(
        message.includes('list_sort_order')
          ? '순서 저장용 컬럼이 아직 없습니다. API DB에 server/db/006_farms_list_sort_order.sql 을 적용해 주세요.'
          : message,
      )
      await load()
    } else {
      setFarms(ordered)
    }
    setSaving(false)
  }

  function applyFarms(next: Farm[]) {
    const ordered = withSortOrder(next)
    farmsRef.current = ordered
    setFarms(ordered)
  }

  function toggleReorder() {
    if (reordering) {
      setReordering(false)
      setDraggingFarmId(null)
      setDraggingProduct(null)
      dragFarmIdRef.current = null
      dragProductRef.current = null
      return
    }
    setReordering(true)
  }

  function onFarmPointerDown(event: PointerEvent<HTMLDivElement>, id: string) {
    if (!reordering || event.button !== 0 || saving) return
    event.preventDefault()
    dragFarmIdRef.current = id
    setDraggingFarmId(id)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onFarmPointerMove(event: PointerEvent<HTMLDivElement>) {
    const dragId = dragFarmIdRef.current
    if (!dragId) return
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-farm-id]')
    const overId = over instanceof HTMLElement ? over.dataset.farmId : undefined
    if (!overId || overId === dragId) return

    const current = farmsRef.current
    if (productFilter) {
      const visibleIds = current
        .filter((farm) => productLabel(farm) === productFilter)
        .map((farm) => farm.id)
      const fromVisible = visibleIds.indexOf(dragId)
      const toVisible = visibleIds.indexOf(overId)
      if (fromVisible < 0 || toVisible < 0 || fromVisible === toVisible) return
      const nextVisible = moveItem(visibleIds, fromVisible, toVisible)
      let cursor = 0
      const next = current.map((farm) => {
        if (productLabel(farm) !== productFilter) return farm
        const id = nextVisible[cursor++]
        return current.find((row) => row.id === id) ?? farm
      })
      applyFarms(next)
      return
    }

    const from = current.findIndex((farm) => farm.id === dragId)
    const to = current.findIndex((farm) => farm.id === overId)
    if (from < 0 || to < 0 || from === to) return
    applyFarms(moveItem(current, from, to))
  }

  function onFarmPointerUp() {
    if (!dragFarmIdRef.current) return
    dragFarmIdRef.current = null
    setDraggingFarmId(null)
    void persistOrder(farmsRef.current)
  }

  function onProductPointerDown(event: PointerEvent<HTMLButtonElement>, label: string) {
    if (!reordering || event.button !== 0 || saving) return
    event.preventDefault()
    productDragMovedRef.current = false
    dragProductRef.current = label
    setDraggingProduct(label)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onProductPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const dragLabel = dragProductRef.current
    if (!dragLabel) return
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-product-label]')
    const overLabel = over instanceof HTMLElement ? over.dataset.productLabel : undefined
    if (!overLabel || overLabel === dragLabel) return
    productDragMovedRef.current = true
    applyFarms(reorderProductBlocks(farmsRef.current, dragLabel, overLabel))
  }

  function onProductPointerUp() {
    if (!dragProductRef.current) return
    const moved = productDragMovedRef.current
    dragProductRef.current = null
    setDraggingProduct(null)
    if (moved) void persistOrder(farmsRef.current)
  }

  function onProductClick(label: string) {
    if (reordering && productDragMovedRef.current) {
      productDragMovedRef.current = false
      return
    }
    setProductFilter(label)
  }

  return (
    <AppShell navItems={adminNavItems} roleLabel="관리자" settingsPath="/admin/none">
      <Header title="메인페이지 순서" subtitle="목록에 노출된 농가" showBack backTo="/admin/farms" />
      <div className="px-4 py-4 md:px-6 max-w-5xl mx-auto space-y-3">
        <ErrorText>{error}</ErrorText>
        <p className="text-sm text-muted">
          {reordering
            ? productFilter
              ? `'${productFilter}' 농가만 드래그해서 순서를 바꾸세요.`
              : '품목 칩을 드래그하면 품목 묶음 순서가, 아래 카드를 드래그하면 농가 순서가 바뀝니다.'
            : '품목 칩으로 같은 품목만 모아 보고, 우측 순서변경으로 배치를 고치세요.'}
        </p>

        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setProductFilter(null)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                productFilter == null ? 'bg-primary text-white' : 'bg-white text-gray-600 border border-gray-200'
              }`}
            >
              전체
              <span className="ml-1 text-xs opacity-70">({farms.length})</span>
            </button>
            {productOptions.map(({ label, count }) => (
              <button
                key={label}
                type="button"
                data-product-label={label}
                onClick={() => onProductClick(label)}
                onPointerDown={(event) => onProductPointerDown(event, label)}
                onPointerMove={onProductPointerMove}
                onPointerUp={onProductPointerUp}
                onPointerCancel={onProductPointerUp}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  reordering ? 'cursor-grab touch-none select-none' : ''
                } ${draggingProduct === label ? 'opacity-60 ring-2 ring-primary' : ''} ${
                  productFilter === label ? 'bg-primary text-white' : 'bg-white text-gray-600 border border-gray-200'
                }`}
                style={reordering ? { touchAction: 'none' } : undefined}
              >
                {label}
                <span className="ml-1 text-xs opacity-70">({count})</span>
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant={reordering ? 'primary' : 'outline'}
            className="shrink-0"
            disabled={saving || farms.length < 2}
            onClick={toggleReorder}
          >
            {reordering ? '완료' : '순서변경'}
          </Button>
        </div>

        {loading ? (
          <PageSpinner />
        ) : visibleFarms.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">표시할 농가가 없습니다.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {visibleFarms.map((farm, index) => {
              const imageUrl = farmLandingImage(farm)
              const orderLabel = (farm.list_sort_order ?? index) + 1
              return (
                <div
                  key={farm.id}
                  data-farm-id={farm.id}
                  className={`${reordering ? 'cursor-grab touch-none select-none' : ''} ${
                    draggingFarmId === farm.id ? 'opacity-60 ring-2 ring-primary rounded-2xl' : ''
                  }`}
                  style={reordering ? { touchAction: 'none' } : undefined}
                  onPointerDown={(event) => onFarmPointerDown(event, farm.id)}
                  onPointerMove={onFarmPointerMove}
                  onPointerUp={onFarmPointerUp}
                  onPointerCancel={onFarmPointerUp}
                >
                  <Card className={`overflow-hidden p-0 ${farm.is_active ? '' : 'opacity-70'}`}>
                    <div className="flex items-stretch gap-3">
                      {imageUrl ? (
                        <div className="w-24 shrink-0 self-stretch sm:w-28">
                          <img src={imageUrl} alt="" className="h-full w-full object-cover" draggable={false} />
                        </div>
                      ) : null}
                      <div className="flex min-w-0 flex-1 items-center gap-3 p-3">
                        <span className="w-6 shrink-0 text-center text-sm font-semibold text-muted">{orderLabel}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-gray-900">{farm.name}</p>
                          <p className="mt-0.5 truncate text-sm text-muted">
                            {farmDisplayLocation(farm, '지역 미등록')}
                            {farm.product_summary ? ` · ${farm.product_summary}` : ''}
                          </p>
                          {!farm.is_active ? (
                            <p className="mt-0.5 text-xs text-amber-700">비활성 — 메인에는 안 보이지만 순서는 유지됩니다</p>
                          ) : null}
                        </div>
                        {reordering ? <GripVertical className="h-5 w-5 shrink-0 text-muted" /> : null}
                      </div>
                    </div>
                  </Card>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
