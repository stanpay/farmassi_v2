import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminNavItems } from '../config/adminNav'
import { supabase } from './supabase'

const STORAGE_KEY = 'adminFarmFilter'
const PARAM = 'farm'
export const NO_FARM_FILTER = 'none'

export interface AdminFarmOption {
  id: string
  name: string
}

function readStoredFarm(): string | 'all' {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY)
    if (!stored || stored === 'all') return 'all'
    return stored
  } catch {
    return 'all'
  }
}

function writeStoredFarm(id: string | 'all') {
  try {
    if (id === 'all') sessionStorage.removeItem(STORAGE_KEY)
    else sessionStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* private mode */
  }
}

/** 통합 admin에서 고른 농가. URL `?farm=` 과 세션에 남겨 입금·송장·카카오를 같이 본다. */
export function useAdminFarmFilter(enabled = true) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [catalog, setCatalog] = useState<AdminFarmOption[]>([])

  const farmId: string | 'all' = useMemo(() => {
    if (!enabled) return 'all'
    const fromUrl = searchParams.get(PARAM)
    if (fromUrl) return fromUrl
    return readStoredFarm()
  }, [enabled, searchParams])

  const setFarmId = useCallback(
    (id: string | 'all') => {
      if (!enabled) return
      writeStoredFarm(id)
      const next = new URLSearchParams(searchParams)
      if (id === 'all') next.delete(PARAM)
      else next.set(PARAM, id)
      setSearchParams(next, { replace: true })
    },
    [enabled, searchParams, setSearchParams],
  )

  useEffect(() => {
    if (!enabled) return
    if (searchParams.get(PARAM)) return
    const stored = readStoredFarm()
    if (stored === 'all') return
    const next = new URLSearchParams(searchParams)
    next.set(PARAM, stored)
    setSearchParams(next, { replace: true })
  }, [enabled, searchParams, setSearchParams])

  useEffect(() => {
    if (!enabled) return
    void supabase
      .from('farms')
      .select('id, name')
      .order('name')
      .then(({ data }) => {
        setCatalog((data as AdminFarmOption[]) ?? [])
      })
  }, [enabled])

  return { farmId, setFarmId, catalog }
}

export function farmFilterChips(
  catalog: AdminFarmOption[],
  ids: Array<string | null | undefined>,
  noneLabel = '농가 미상',
): { id: string; name: string; count: number }[] {
  const counts = new Map<string, number>()
  let none = 0
  for (const id of ids) {
    if (!id) {
      none += 1
      continue
    }
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const chips = catalog.map((farm) => ({
    id: farm.id,
    name: farm.name,
    count: counts.get(farm.id) ?? 0,
  }))
  if (none > 0) {
    chips.push({ id: NO_FARM_FILTER, name: noneLabel, count: none })
  }
  return chips.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))
}

export function matchesFarmFilter(farmId: string | 'all', rowFarmId: string | null | undefined) {
  if (farmId === 'all') return true
  if (farmId === NO_FARM_FILTER) return !rowFarmId
  return rowFarmId === farmId
}

export function withAdminFarmQuery(path: string, farmId: string | 'all') {
  if (farmId === 'all') return path
  const joiner = path.includes('?') ? '&' : '?'
  return `${path}${joiner}farm=${encodeURIComponent(farmId)}`
}

const FARM_FILTER_NAV = new Set(['/admin/deposits', '/admin/kakao', '/admin/shipments'])

export function adminNavWithFarmFilter(farmId: string | 'all') {
  return adminNavItems.map((item) =>
    FARM_FILTER_NAV.has(item.to) ? { ...item, to: withAdminFarmQuery(item.to, farmId) } : item,
  )
}
