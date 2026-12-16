import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { FarmFilterChips } from '../../components/shared/FarmFilterChips'
import { OrderItem } from '../../components/shared/OrderItem'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageSpinner } from '../../components/ui/Feedback'
import { formatDateTime } from '../../lib/format'
import { toOrderListModel, type OrderRow } from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import {
  adminNavWithFarmFilter,
  farmFilterChips,
  matchesFarmFilter,
  NO_FARM_FILTER,
  useAdminFarmFilter,
} from '../../lib/useAdminFarmFilter'
import { useDevTestEnabled } from '../../lib/useDevTestEnabled'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'
import { AlimtalkSendDialog } from './AlimtalkSendDialog'
import { AlimtalkTimeline, type TimelineLog, type TimelineProfile } from './AlimtalkTimeline'
import { DeliveryWebhookEvents } from './DeliveryWebhookEvents'
import { DevTestTools } from './DevTestTools'

// 알림톡 발송 로그 (관리자). 서버가 1분마다 알리고에 결과를 물어 채운다.
// 알림톡 실패 사유는 알리고 rslt_message, 대체문자 결과는 sms_list 의 sms_state 그대로다.

type Result = 'pending' | 'alimtalk' | 'sms' | 'failed'

interface LogRow extends Omit<TimelineLog, 'orders'> {
  id: string
  kind: string
  farm_id: string | null
  order_id: string | null
  user_id: string | null
  sent_by: string | null
  resend_of: string | null
  phone: string | null
  tpl_code: string | null
  result: Result
  at_rslt: string | null
  at_rslt_message: string | null
  smid: string | null
  sms_state: string | null
  fail_reason: string | null
  message: string | null
  response: Record<string, unknown> | null
  created_at: string
  checked_at: string | null
  alerted_at: string | null
  farms: { name: string } | null
  orders: ({ order_no: string } & NonNullable<TimelineLog['orders']>) | null
  /** 보낼 때 남긴 주문번호 (주문이 지워져도 남는다) */
  order_no: string | null
}

const KIND_LABEL: Record<string, string> = {
  order_done: '주문완료',
  tracking: '택배번호',
  delivered: '배송완료',
  signup: '회원가입',
}

const RESULT_LABEL: Record<Result, { label: string; variant: 'primary' | 'accent' | 'neutral' | 'cold' }> = {
  pending: { label: '확인 중', variant: 'neutral' },
  alimtalk: { label: '알림톡 도착', variant: 'primary' },
  sms: { label: '문자로 도착', variant: 'cold' },
  failed: { label: '실패', variant: 'accent' },
}

function maskPhone(phone: string | null) {
  if (!phone) return '번호 없음'
  return phone.length >= 10 ? `${phone.slice(0, 3)}-****-${phone.slice(-4)}` : phone
}

function formatPhone(phone: string | null | undefined) {
  if (!phone) return '-'
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  return phone
}

/** 알리고 결과의 발신번호(대체문자·알림톡 sender). 수신(phone)과 다를 수 있다. */
function aligoSender(response: Record<string, unknown> | null): string | null {
  if (!response) return null
  const check = response.result_check as Record<string, unknown> | undefined
  const at = check?.alimtalk as Record<string, unknown> | undefined
  const sms = check?.sms as Record<string, unknown> | undefined
  const sender = at?.sender ?? sms?.sender
  return typeof sender === 'string' && sender.trim() ? sender.trim() : null
}

export function AdminAlimtalkLogs({ scopedFarmId }: { scopedFarmId?: string } = {}) {
  const farmScoped = Boolean(scopedFarmId)
  const [rows, setRows] = useState<LogRow[] | null>(null)
  const [error, setError] = useState('')
  const [failedAt, setFailedAt] = useState<string | null>(null)
  const adminFarm = useAdminFarmFilter(!farmScoped)
  const farmId = farmScoped ? scopedFarmId! : adminFarm.farmId
  const setFarmId = adminFarm.setFarmId
  const [onlyFailed, setOnlyFailed] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  // null: 닫힘, 'new': 새로 수동 발송, 그 밖: 재전송할 로그 id
  const [sending, setSending] = useState<string | null>(null)
  const [profiles, setProfiles] = useState<Record<string, TimelineProfile>>({})
  const [ordersById, setOrdersById] = useState<Record<string, OrderRow>>({})
  // 알림톡 발송 로그 / 배송 웹훅 수신 기록
  const [view, setView] = useState<'logs' | 'webhooks'>('logs')
  const devTestEnabled = useDevTestEnabled()
  const [testing, setTesting] = useState(false)
  const deliveryPlan = useOrderDeliveryPlan()

  const load = useCallback(async () => {
    let query = supabase
      .from('alimtalk_logs')
      .select(
        '*, farms(name), orders(order_no, paid_at, deposit_confirmed_at, completed_at,' +
          ' deposit_transactions(occurred_at, created_at, provider),' +
          ' shipments(id, status, tracker_first_event_at, tracker_first_event_name, started_at, started_via, started_webhook_at,' +
          ' delivered_at, delivered_via, delivered_webhook_at, tracker_delivered_event_at))',
      )
      .order('created_at', { ascending: false })
      .limit(300)
    if (scopedFarmId) query = query.eq('farm_id', scopedFarmId)
    const { data, error: loadError } = await query
    // 1분마다 다시 읽는다. 한 번 실패했다고 목록을 비우지 않는다 — 전에 읽은 목록을 두고
    // 위에 '새로고침 실패'만 알린다. 다음에 성공하면 알림을 지운다 (11/25: 서버 재시작·DB 변경 중
    // 한 번 실패하면 화면이 비고 새로고침 전까지 돌아오지 않았다).
    if (loadError) {
      setError(loadError.message)
      setFailedAt(new Date().toISOString())
      setRows((prev) => prev ?? [])
      return
    }
    setError('')
    setFailedAt(null)
    const list = (data as LogRow[]) ?? []
    setRows(list)
    // 회원가입 알림톡의 시작 시각(가입·연락처 저장)은 회원 정보에 있다. 로그→회원 연결이 둘(받는 회원,
    // 보낸 관리자)이라 한 번에 붙여 읽지 않고 따로 읽는다.
    const ids = [...new Set(list.filter((r) => r.kind === 'signup' && r.user_id).map((r) => r.user_id as string))]
    if (ids.length > 0) {
      const { data: people } = await supabase.from('profiles').select('id, created_at, phone_first_set_at').in('id', ids)
      setProfiles(Object.fromEntries(((people ?? []) as ({ id: string } & TimelineProfile)[]).map((p) => [p.id, p])))
    }
    const orderIds = [...new Set(list.map((r) => r.order_id).filter((id): id is string => Boolean(id)))]
    if (orderIds.length === 0) {
      setOrdersById({})
      return
    }
    const { data: orders } = await supabase
      .from('orders')
      .select('*, order_items(*), shipments(*), farms(name, slug)')
      .in('id', orderIds)
    setOrdersById(Object.fromEntries(((orders as OrderRow[]) ?? []).map((order) => [order.id, order])))
  }, [scopedFarmId])

  useEffect(() => {
    void load()
    // 확인 중인 건이 결과로 바뀌는 걸 보려고 1분마다 다시 읽는다 (서버 확인 주기와 같음).
    const timer = window.setInterval(() => void load(), 60_000)
    return () => window.clearInterval(timer)
  }, [load])

  const failedRows = useMemo(
    () => (rows ?? []).filter((row) => row.result === 'failed'),
    [rows],
  )
  const farms = useMemo(
    () => farmFilterChips(adminFarm.catalog, failedRows.map((row) => row.farm_id), '농가 없음 (회원가입·시험)'),
    [adminFarm.catalog, failedRows],
  )

  const farmRows = useMemo(
    () => (rows ?? []).filter((row) => farmScoped || matchesFarmFilter(farmId, row.farm_id)),
    [rows, farmId, farmScoped],
  )
  const visible = useMemo(
    () => farmRows.filter((row) => !onlyFailed || row.result === 'failed'),
    [farmRows, onlyFailed],
  )
  const failedCount = farmRows.filter((row) => row.result === 'failed').length

  const body = (
    <>
      <Header title="카카오톡" subtitle={farmScoped || view === 'logs' ? '알림톡 발송 로그' : '배송 웹훅 수신 기록'} />
      <div className="px-4 py-4 md:px-6 max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button type="button" onClick={() => setSending('new')}>
              수동 발송
            </Button>
            {!farmScoped && devTestEnabled && (
              <Button type="button" variant="outline" onClick={() => setTesting(true)}>
                시험 도구 (dev)
              </Button>
            )}
          </div>
          {!farmScoped && (
            <Link to="/admin/kakao/template" className="text-sm text-primary underline">
              템플릿 보기 →
            </Link>
          )}
        </div>
        {!farmScoped && (
        <div className="flex gap-2" role="tablist" aria-label="기록 종류">
          {([
            ['logs', '알림톡 발송'],
            ['webhooks', '배송 웹훅 수신'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                view === id ? 'bg-primary text-white' : 'border border-gray-200 bg-white text-muted hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        )}
        {!farmScoped && view === 'webhooks' ? (
          <DeliveryWebhookEvents />
        ) : (
        <>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} />
            실패만 보기 {failedCount > 0 && <Badge variant="accent">{failedCount}</Badge>}
          </label>
        </div>
        <p className="text-xs text-muted">
          알림톡이 실패하면 같은 내용이 문자로 갑니다. 서버가 1분마다 결과를 확인하고, 문자까지 실패하면
          관리자에게 메일로 알립니다.
        </p>

        {!farmScoped && (
          <FarmFilterChips farms={farms} selectedId={farmId} onSelect={setFarmId} allCount={failedRows.length} />
        )}

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>
              로그를 다시 읽지 못했습니다
              {failedAt && ` (${new Date(failedAt).toLocaleTimeString('ko-KR', { hour12: false })})`}: {error}.{' '}
              {rows && rows.length > 0 ? '아래는 직전에 읽은 목록입니다. ' : ''}1분 뒤 다시 시도합니다.
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
              지금 다시 시도
            </Button>
          </div>
        )}
        {rows === null ? (
          <PageSpinner label="로그 불러오는 중..." />
        ) : visible.length === 0 ? (
          error ? null : (
            <p className="text-sm text-muted">{onlyFailed ? '실패한 발송이 없습니다.' : '발송 기록이 없습니다.'}</p>
          )
        ) : (
          visible.map((row) => {
            const result = RESULT_LABEL[row.result] ?? RESULT_LABEL.pending
            const expanded = open === row.id
            const order = row.order_id ? ordersById[row.order_id] : undefined
            const sender = aligoSender(row.response)
            return (
              <Card key={row.id} className="space-y-2">
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left space-y-1"
                    onClick={() => setOpen(expanded ? null : row.id)}
                    aria-expanded={expanded}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={result.variant}>{result.label}</Badge>
                      <span className="font-bold">{KIND_LABEL[row.kind] ?? row.kind}</span>
                      <span className="text-sm text-muted">{row.farms?.name ?? '농가 없음'}</span>
                      {row.sent_by && (
                        <Badge variant="neutral">{row.resend_of ? '재전송' : '수동 발송'}</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                      {(row.order_no ?? row.orders?.order_no) && (
                        <span className="font-medium text-gray-900">주문 {row.order_no ?? row.orders?.order_no}</span>
                      )}
                      <span>{formatDateTime(row.created_at)}</span>
                      <span>수신 {maskPhone(row.phone)}</span>
                      <span>{row.tpl_code}</span>
                    </div>
                    {row.fail_reason && <p className="text-sm text-red-600">{row.fail_reason}</p>}
                  </button>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : row.id)}
                    >
                      {expanded ? '접기' : '상세'}
                      <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </Button>
                    {/* 실패·문자로 도착 포함 모든 건. 주문·회원이 없는 기록은 처음 보낸 번호로 다시 보낸다. */}
                    {row.phone && (
                      <Button
                        type="button"
                        size="sm"
                        variant={row.result === 'failed' ? 'primary' : 'ghost'}
                        onClick={() => setSending(row.id)}
                      >
                        재전송
                      </Button>
                    )}
                  </div>
                </div>
                {expanded && (
                  <div className="space-y-3 border-t border-gray-100 pt-3">
                    {order ? (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted">주문</p>
                        <OrderItem
                          order={{ ...toOrderListModel(order), deliveryPlan: deliveryPlan(order) }}
                        />
                      </div>
                    ) : row.order_id ? (
                      <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-2 text-xs text-muted">
                        주문 카드를 불러오지 못했습니다. 권한이 없거나 삭제된 주문일 수 있습니다.
                      </p>
                    ) : (
                      <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-2 text-xs text-muted">
                        주문에 묶이지 않은 발송입니다 (회원가입·시험 등).
                      </p>
                    )}
                    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 text-xs">
                      <dt className="text-muted">수신 번호</dt>
                      <dd>
                        {formatPhone(row.phone)}
                        <span className="ml-1 text-muted">
                          {row.kind === 'tracking' || row.kind === 'delivered'
                            ? '(받는 분 + 입금자 등, 번호 다를 때)'
                            : '(입금자 연락처 우선)'}
                        </span>
                      </dd>
                      <dt className="text-muted">발신 번호</dt>
                      <dd>
                        {sender ? formatPhone(sender) : '아직 없음'}
                        <span className="ml-1 text-muted">(알리고·대체문자)</span>
                      </dd>
                      <dt className="text-muted">시간 (초)</dt>
                      <dd>
                        <AlimtalkTimeline log={row} profile={row.user_id ? profiles[row.user_id] : null} />
                      </dd>
                      <dt className="text-muted">알림톡 결과</dt>
                      <dd>{row.at_rslt ? `${row.at_rslt} · ${row.at_rslt_message ?? ''}` : '아직 없음'}</dd>
                      <dt className="text-muted">대체문자</dt>
                      <dd>{row.smid ? `${row.sms_state ?? '확인 중'} (smid ${row.smid})` : '없음'}</dd>
                      <dt className="text-muted">마지막 확인</dt>
                      <dd>{row.checked_at ? formatDateTime(row.checked_at) : '-'}</dd>
                      <dt className="text-muted">관리자 알림</dt>
                      <dd>{row.alerted_at ? formatDateTime(row.alerted_at) : '-'}</dd>
                      <dt className="text-muted">보낸 내용</dt>
                      <dd className="whitespace-pre-wrap">{row.message ?? '-'}</dd>
                    </dl>
                  </div>
                )}
              </Card>
            )
          })
        )}
        </>
        )}
      </div>
      {!farmScoped && <DevTestTools open={testing} onClose={() => setTesting(false)} onChanged={() => void load()} />}
      <AlimtalkSendDialog
        open={sending !== null}
        logId={sending && sending !== 'new' ? sending : null}
        farmId={farmScoped ? scopedFarmId : farmId === 'all' || farmId === NO_FARM_FILTER ? undefined : farmId}
        onClose={() => setSending(null)}
        onSent={() => void load()}
      />
    </>
  )

  if (farmScoped) return body
  return (
    <AppShell navItems={adminNavWithFarmFilter(farmId)} roleLabel="관리자" settingsPath="/admin/none">
      {body}
    </AppShell>
  )
}
