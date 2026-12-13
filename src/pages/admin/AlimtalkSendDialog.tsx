import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AccountPicker, type ProfileOption } from '../../components/shared/FarmContractFields'
import { Button } from '../../components/ui/Button'
import { ErrorText } from '../../components/ui/Feedback'
import { Input } from '../../components/ui/Field'
import { invokeFunction } from '../../lib/functions'
import { supabase } from '../../lib/supabase'
import { OrderNoCombobox, RECENT_ORDER_LIMIT, type RecentOrder } from './OrderNoCombobox'

// 알림톡 수동 발송·재전송 (관리자, 서버 RPC alimtalk-manual).
//
// 템플릿 문구는 알리고에 등록된 그대로라 고칠 수 없다. 고칠 수 있는 건 변수 값뿐이고,
// 받는 사람과 발신 채널은 서버가 주문·회원 정보로 정한다.

interface Template {
  kind: string
  name: string
  code: string
  content: string
  buttons: string[]
  variables: string[]
  target: 'order' | 'user'
}

interface Prepared {
  kind: string
  orderId: string | null
  userId: string | null
  orderNo: string | null
  farmName: string | null
  recipientName: string | null
  recipientPhone: string | null
  variables: Record<string, string>
  /** 주문·회원이 없는 기록의 재전송: 처음 보낸 번호로 간다. */
  fromLog?: boolean
}

interface SendResult {
  sent: boolean
  skipped?: string
  error?: string
  message?: string
}

function preparedKey(item: Pick<Prepared, 'orderId' | 'userId' | 'fromLog'>) {
  if (item.fromLog) return 'log'
  if (item.orderId) return `o:${item.orderId}`
  if (item.userId) return `u:${item.userId}`
  return 'unknown'
}

function resultText(result: SendResult) {
  if (result.sent) return '발송 요청됨'
  return result.skipped ?? result.error ?? result.message ?? '알 수 없는 이유'
}

/**
 * logId 가 있으면 그 로그를 재전송, 없으면 새로 수동 발송.
 * initialKind·initialOrderId 를 주면 그 템플릿·주문으로 바로 채운다 (송장 탭의 알림톡 재전송).
 */
export function AlimtalkSendDialog({
  open,
  logId,
  initialKind,
  initialOrderId,
  farmId,
  onClose,
  onSent,
}: {
  open: boolean
  logId: string | null
  initialKind?: string
  initialOrderId?: string
  /** 있으면 그 농가 주문만 고르고, 회원가입 알림은 숨긴다. */
  farmId?: string
  onClose: () => void
  onSent: () => void
}) {
  const [templates, setTemplates] = useState<Template[]>([])
  const [kind, setKind] = useState('')
  const [orderNo, setOrderNo] = useState('')
  const [profiles, setProfiles] = useState<ProfileOption[]>([])
  const [recentOrders, setRecentOrders] = useState<RecentOrder[] | null>(null)
  const [loaded, setLoaded] = useState<Prepared[]>([])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [valuesByKey, setValuesByKey] = useState<Record<string, Record<string, string>>>({})
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [results, setResults] = useState<Record<string, SendResult>>({})

  const resend = Boolean(logId)
  const visibleTemplates = farmId ? templates.filter((t) => t.target === 'order') : templates
  const template = visibleTemplates.find((t) => t.kind === kind) ?? templates.find((t) => t.kind === kind)
  const prepared = loaded.find((item) => preparedKey(item) === activeKey) ?? loaded[0] ?? null
  const values = prepared ? (valuesByKey[preparedKey(prepared)] ?? {}) : {}
  const selectedOrderIds = loaded.map((item) => item.orderId).filter((id): id is string => Boolean(id))
  const selectedUserIds = loaded.map((item) => item.userId).filter((id): id is string => Boolean(id))
  const sentCount = loaded.filter((item) => results[preparedKey(item)]?.sent).length
  const remaining = loaded.length - sentCount
  const failCount = loaded.filter((item) => {
    const result = results[preparedKey(item)]
    return result && !result.sent
  }).length

  function putPrepared(data: Prepared) {
    const key = preparedKey(data)
    setLoaded((list) => (list.some((item) => preparedKey(item) === key) ? list : [...list, data]))
    setValuesByKey((current) => ({ ...current, [key]: data.variables }))
    setActiveKey(key)
    setResults((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function dropPrepared(key: string) {
    setLoaded((list) => {
      const next = list.filter((item) => preparedKey(item) !== key)
      setActiveKey((current) => {
        if (current !== key) return current
        return next[0] ? preparedKey(next[0]) : null
      })
      return next
    })
    setValuesByKey((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    setResults((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function clearLoaded() {
    setLoaded([])
    setActiveKey(null)
    setValuesByKey({})
    setResults({})
  }

  // 열 때마다 처음 상태로. 재전송이면 그 로그로 바로 채운다.
  useEffect(() => {
    if (!open) return
    setKind('')
    setOrderNo('')
    setLoaded([])
    setActiveKey(null)
    setValuesByKey({})
    setError('')
    setResults({})
    let cancelled = false
    void (async () => {
      try {
        const { templates: list } = await invokeFunction<{ templates: Template[] }>('alimtalk-manual', {
          action: 'templates',
        })
        if (cancelled) return
        setTemplates(list)
        if (logId) {
          const data = await invokeFunction<Prepared>('alimtalk-manual', { action: 'prepare', logId })
          if (cancelled) return
          setKind(data.kind)
          putPrepared(data)
        } else if (initialKind && initialOrderId) {
          setKind(initialKind)
          const data = await invokeFunction<Prepared>('alimtalk-manual', {
            action: 'prepare',
            kind: initialKind,
            orderId: initialOrderId,
          })
          if (cancelled) return
          putPrepared(data)
          setOrderNo(data.orderNo ?? '')
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, logId, initialKind, initialOrderId])

  // 회원가입 안내를 고르면 받을 회원 목록을 읽는다.
  useEffect(() => {
    if (!open || template?.target !== 'user' || profiles.length > 0) return
    void supabase
      .from('profiles')
      .select('id, display_name, phone, avatar_url')
      .order('display_name')
      .then(({ data }) => setProfiles((data as ProfileOption[]) ?? []))
  }, [open, template?.target, profiles.length])

  // 주문 알림 템플릿을 고르면 최신 주문 목록을 읽는다 (드롭다운용).
  useEffect(() => {
    if (!open || template?.target !== 'order' || recentOrders !== null) return
    let query = supabase
      .from('orders')
      .select('id, order_no, status, created_at, sender_name, recipient_name, depositor_name, farms(name)')
      .order('created_at', { ascending: false })
      .limit(RECENT_ORDER_LIMIT)
    if (farmId) query = query.eq('farm_id', farmId)
    void query.then(({ data }) => setRecentOrders((data as RecentOrder[]) ?? []))
  }, [open, template?.target, recentOrders, farmId])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pending) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, pending, onClose])

  async function prepare(target: { orderId?: string; userId?: string }) {
    setError('')
    try {
      const data = await invokeFunction<Prepared>('alimtalk-manual', { action: 'prepare', kind, ...target })
      putPrepared(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function toggleOrder(order: RecentOrder) {
    const key = `o:${order.id}`
    if (loaded.some((item) => item.orderId === order.id)) {
      dropPrepared(key)
      return
    }
    await prepare({ orderId: order.id })
  }

  async function findOrder() {
    const no = orderNo.trim().toUpperCase()
    if (!no) return
    setError('')
    const already = loaded.find((item) => item.orderNo === no)
    if (already) {
      setActiveKey(preparedKey(already))
      return
    }
    let query = supabase.from('orders').select('id').eq('order_no', no)
    if (farmId) query = query.eq('farm_id', farmId)
    const { data, error: findError } = await query.maybeSingle()
    if (findError) return setError(findError.message)
    if (!data) return setError(`주문번호 ${no} 를 찾지 못했습니다.`)
    await prepare({ orderId: (data as { id: string }).id })
  }

  async function send() {
    if (loaded.length === 0) return
    setPending(true)
    setError('')
    let anySent = false
    for (const item of loaded) {
      const key = preparedKey(item)
      if (results[key]?.sent) continue
      const itemValues = valuesByKey[key] ?? {}
      const itemMissing = (template?.variables ?? []).filter((name) => !(itemValues[name] ?? '').trim())
      if (itemMissing.length > 0) {
        setResults((current) => ({
          ...current,
          [key]: { sent: false, error: `비어 있는 변수: ${itemMissing.join(', ')}` },
        }))
        continue
      }
      try {
        const data = await invokeFunction<SendResult>('alimtalk-manual', {
          action: 'send',
          kind,
          orderId: item.orderId,
          userId: item.userId,
          variables: itemValues,
          resendOf: logId ?? undefined,
        })
        if (data.sent) anySent = true
        setResults((current) => ({ ...current, [key]: data }))
      } catch (e) {
        setResults((current) => ({
          ...current,
          [key]: { sent: false, error: e instanceof Error ? e.message : String(e) },
        }))
      }
    }
    if (anySent) onSent()
    setPending(false)
  }

  const missing = useMemo(() => {
    const names = template?.variables ?? []
    return loaded.some((item) => names.some((name) => !(valuesByKey[preparedKey(item)]?.[name] ?? '').trim()))
  }, [template, loaded, valuesByKey])
  const allSent = loaded.length > 0 && loaded.every((item) => results[preparedKey(item)]?.sent)

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="닫기" disabled={pending} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="alimtalk-send-title"
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-lg"
      >
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 id="alimtalk-send-title" className="text-lg font-bold">
            {resend ? '알림톡 재전송' : '알림톡 수동 발송'}
          </h2>
          <p className="mt-1 text-xs text-muted">템플릿 문구는 고칠 수 없고, 변수 값만 바꿔 보낼 수 있습니다.</p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!resend && (
            <div className="space-y-2">
              <span className="text-xs font-medium text-muted">템플릿</span>
              <div className="flex flex-wrap gap-2">
                {visibleTemplates.map((t) => (
                  <button
                    key={t.kind}
                    type="button"
                    aria-pressed={kind === t.kind}
                    onClick={() => {
                      setKind(t.kind)
                      clearLoaded()
                      setError('')
                    }}
                    className={`rounded-full border px-3 py-1.5 text-sm ${
                      kind === t.kind ? 'border-primary bg-primary text-white' : 'border-gray-200 bg-white'
                    }`}
                  >
                    {t.name} <span className="text-xs opacity-70">{t.code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!resend && template?.target === 'order' && (
            <div className="space-y-2">
              <form
                className="flex items-start gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void findOrder()
                }}
              >
                <div className="flex-1">
                  <OrderNoCombobox
                    multiple
                    selectedIds={selectedOrderIds}
                    value={orderNo}
                    onChange={setOrderNo}
                    orders={recentOrders}
                    onPick={(order) => void toggleOrder(order)}
                  />
                </div>
                {/* 목록이 입력칸 아래로 펼쳐져도 버튼은 입력칸 옆에 둔다 (라벨 높이만큼 내림). */}
                <Button type="submit" variant="ghost" className="mt-5">
                  불러오기
                </Button>
              </form>
              <p className="text-xs text-muted">
                목록에서 주문을 누르면 채워집니다. 여러 건을 고를 수 있고, 다시 누르면 빠집니다.
                최신 {RECENT_ORDER_LIMIT}건에 없는 주문은 번호를 입력한 뒤 <strong>불러오기</strong>로 찾습니다.
              </p>
            </div>
          )}

          {!resend && template?.target === 'user' && (
            <div className="space-y-2">
              <AccountPicker
                label="받을 회원"
                profiles={profiles}
                selectedIds={selectedUserIds}
                onAdd={(id) => void prepare({ userId: id })}
                onRemove={(id) => dropPrepared(`u:${id}`)}
              />
              <p className="text-xs text-muted">여러 명을 고르면 같은 회원가입 안내를 각각 보냅니다.</p>
            </div>
          )}

          {loaded.length > 0 && template && (
            <>
              {loaded.length > 1 && (
                <ul className="space-y-1.5" aria-label="보낼 대상">
                  {loaded.map((item) => {
                    const key = preparedKey(item)
                    const result = results[key]
                    const active = preparedKey(prepared ?? item) === key
                    return (
                      <li
                        key={key}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${
                          active ? 'bg-primary-light' : 'bg-gray-50'
                        }`}
                      >
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setActiveKey(key)}>
                          <span className="font-medium">
                            {item.orderNo ?? item.recipientName ?? '대상'}
                            {item.farmName && <span className="font-normal text-muted"> · {item.farmName}</span>}
                          </span>
                          <span className="block text-xs text-muted">
                            {item.recipientName ? `${item.recipientName} · ` : ''}
                            {item.recipientPhone ?? '휴대폰 번호 없음'}
                            {result ? ` · ${resultText(result)}` : ''}
                          </span>
                        </button>
                        {!resend && (
                          <button
                            type="button"
                            className="shrink-0 text-xs text-muted disabled:opacity-50"
                            disabled={pending}
                            onClick={() => dropPrepared(key)}
                          >
                            빼기
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}

              {prepared && (
                <>
                  <dl className="grid grid-cols-[5rem_1fr] gap-x-2 gap-y-1 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                    <dt className="text-muted">템플릿</dt>
                    <dd>
                      {template.name} <span className="text-xs text-muted">{template.code}</span>
                    </dd>
                    <dt className="text-muted">받는 사람</dt>
                    <dd>
                      {prepared.recipientName ? `${prepared.recipientName} · ` : ''}
                      {prepared.recipientPhone ?? '휴대폰 번호 없음'}
                      {prepared.fromLog && (
                        <span className="block text-xs text-muted">
                          주문·회원 정보가 없는 기록이라 처음 보냈던 번호로 보냅니다. 변수는 그때 보낸 내용에서 채웠습니다.
                        </span>
                      )}
                    </dd>
                    {!prepared.orderNo && prepared.farmName && (
                      <>
                        <dt className="text-muted">농가</dt>
                        <dd>{prepared.farmName}</dd>
                      </>
                    )}
                    {prepared.orderNo && (
                      <>
                        <dt className="text-muted">주문</dt>
                        <dd>
                          {prepared.orderNo} {prepared.farmName && <span className="text-muted">· {prepared.farmName}</span>}
                        </dd>
                      </>
                    )}
                  </dl>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-muted">
                      변수 (자동으로 채움, 고칠 수 있음
                      {loaded.length > 1 ? ` · ${prepared.orderNo ?? prepared.recipientName ?? '이 대상'}만` : ''})
                    </span>
                    {template.variables.map((name) => (
                      <Input
                        key={`${preparedKey(prepared)}-${name}`}
                        label={name}
                        value={values[name] ?? ''}
                        maxLength={200}
                        onChange={(e) => {
                          const key = preparedKey(prepared)
                          const next = e.target.value
                          setValuesByKey((current) => ({
                            ...current,
                            [key]: { ...(current[key] ?? {}), [name]: next },
                          }))
                        }}
                        aria-invalid={!(values[name] ?? '').trim()}
                      />
                    ))}
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs font-medium text-muted">보낼 내용 미리보기</span>
                    <Preview content={template.content} values={values} />
                    <p className="text-xs text-muted">버튼: {template.buttons.join(', ')}</p>
                  </div>
                </>
              )}
            </>
          )}

          {error && <ErrorText>{error}</ErrorText>}
          {(sentCount > 0 || failCount > 0) && (
            <p className={`text-sm ${failCount > 0 ? 'text-red-600' : 'text-primary'}`} role="status">
              {sentCount > 0 &&
                `발송을 ${sentCount}건 요청했습니다. 도착 결과는 1분쯤 뒤 로그에 나옵니다.`}
              {sentCount > 0 && failCount > 0 ? ' ' : ''}
              {failCount > 0 && `${failCount}건은 보내지 못했습니다. 목록에서 이유를 확인하세요.`}
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
          <Button type="button" variant="ghost" fullWidth disabled={pending} onClick={onClose}>
            닫기
          </Button>
          <Button
            type="button"
            fullWidth
            disabled={pending || loaded.length === 0 || missing || allSent}
            onClick={() => void send()}
          >
            {pending
              ? '보내는 중...'
              : allSent
                ? '보냄'
                : resend
                  ? '다시 보내기'
                  : remaining > 1
                    ? `${remaining}건 보내기`
                    : '보내기'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** 템플릿 문구에 변수 값을 넣어 보여 준다. 비어 있는 변수는 빨간 #{이름} 으로 남긴다. */
function Preview({ content, values }: { content: string; values: Record<string, string> }) {
  const parts = content.split(/(#\{[^}]+\})/g)
  return (
    <div className="whitespace-pre-wrap rounded-xl border border-gray-200 bg-[#fef9c3]/40 px-3 py-2 text-sm">
      {parts.map((part, i) => {
        const m = /^#\{([^}]+)\}$/.exec(part)
        if (!m) return <span key={i}>{part}</span>
        const value = (values[m[1]] ?? '').trim()
        return value ? (
          <strong key={i} className="font-semibold">
            {value}
          </strong>
        ) : (
          <span key={i} className="text-red-600">
            {part}
          </span>
        )
      })}
    </div>
  )
}
