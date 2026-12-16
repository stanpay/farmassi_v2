// 알림톡 1건이 나가기까지의 시각을 초 단위로 (카카오톡 발송 로그 펼침).
//
// 주문완료: 은행 입금(뱅크다 거래 시각) → 뱅크다에서 가져옴 → 입금완료 처리 → 발송
// 택배번호: 배송시작(택배사 기록 중 가장 이른 것) → 웹훅 수신 → 접수 확인 → 발송
//          (웹훅이 아니라 조회·등록 직후 조회로 확인했으면 그 경로를 적는다)
// 배송완료: 웹훅 수신 → 접수 확인 → 택배사 배달완료(Delivery Tracker) → 웹훅 수신 → 배송완료 처리 → 발송
// 회원가입: 가입 → 연락처 저장(처음) → 발송
// 공통 발송: 발송 요청(서버→알리고) → 알리고 접수 → 카카오 발송 → 결과 수신 → 리포트 → 대체문자 발송

import { formatGap, formatSeconds } from '../../lib/timeFormat'

export interface TimelineDeposit {
  occurred_at: string | null
  created_at: string | null
  provider: string | null
}

export interface TimelineShipment {
  id?: string
  status: string
  tracker_first_event_at: string | null
  /** 배송시작으로 잡은 택배사 첫 기록 이름 (집하·접수·캠프도착 등) */
  tracker_first_event_name?: string | null
  started_at: string | null
  started_via?: string | null
  started_webhook_at?: string | null
  delivered_at?: string | null
  delivered_via?: string | null
  delivered_webhook_at?: string | null
  tracker_delivered_event_at?: string | null
}

/** 회원가입 알림톡의 받는 회원 (로그 화면이 따로 읽어 넘긴다) */
export interface TimelineProfile {
  created_at: string | null
  phone_first_set_at: string | null
}

const VIA_NOTE: Record<string, string> = {
  webhook: '웹훅을 받고 다시 조회해 확인',
  poll: '서버 정기 조회로 확인 (웹훅 못 받음)',
  register: '송장 등록 직후 조회로 확인',
}

export interface TimelineLog {
  kind: string
  created_at: string
  at_req_at: string | null
  at_sent_at: string | null
  at_result_at: string | null
  at_report_at: string | null
  sms_sent_at: string | null
  result: string
  /** 배송 알림이 어느 송장 것인지 (다중 송장). 예전 기록은 없다. */
  shipment_id?: string | null
  orders: {
    paid_at?: string | null
    completed_at?: string | null
    deposit_confirmed_at?: string | null
    deposit_transactions?: TimelineDeposit[] | null
    shipments?: TimelineShipment[] | null
  } | null
}

interface Step {
  label: string
  note?: string
  at: string
}

function steps(log: TimelineLog, profile?: TimelineProfile | null): Step[] {
  const out: Step[] = []
  const order = log.orders
  // 주문 알림톡이 보여 주는 앞 단계 (11/26 박지훈·사용자 정리):
  //   주문완료: 은행 입금 · 뱅크다에서 가져옴 · 입금완료 처리
  //   택배번호: 배송시작 · 웹훅 수신 · 접수 확인          (입금 3줄은 뺀다)
  //   배송완료: 웹훅 수신 · 접수 확인 · 택배사 배달완료 · 웹훅 수신 · 배송완료 처리  (입금 3줄·배송시작은 뺀다)
  const ORDER_STAGE: Record<string, number> = { order_done: 1, tracking: 2, delivered: 3 }
  const stage = ORDER_STAGE[log.kind] ?? 0
  if (stage === 1 && order) {
    const deposits = (order.deposit_transactions ?? []).filter((d) => d.occurred_at)
    const deposit = deposits.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0]
    if (deposit?.occurred_at) {
      out.push({
        label: deposit.provider === 'bankda' ? '은행 입금' : '입금 기록',
        note: deposit.provider === 'bankda' ? '뱅크다가 준 거래 시각' : `${deposit.provider ?? ''} 입력`,
        at: deposit.occurred_at,
      })
    }
    if (deposit?.provider === 'bankda' && deposit.created_at) {
      out.push({ label: '뱅크다에서 가져옴', note: '서버가 뱅크다 조회로 받은 시각', at: deposit.created_at })
    }
    const paid = order.paid_at ?? order.deposit_confirmed_at
    if (paid) out.push({ label: '입금완료 처리', at: paid })
  }
  if (stage >= 2 && order) {
    // 그 알림의 송장. 예전 기록(송장 표시 없음)은 접수된 송장 중 하나로 본다.
    const shipment = log.shipment_id
      ? (order.shipments ?? []).find((s) => s.id === log.shipment_id)
      : (order.shipments ?? []).find((s) => s.status !== 'cancelled' && s.started_at)
    if (stage === 2 && shipment?.tracker_first_event_at) {
      out.push({
        label: '배송시작',
        note: `택배사 기록 중 가장 이른 것${shipment.tracker_first_event_name ? ` (${shipment.tracker_first_event_name})` : ''}`,
        at: shipment.tracker_first_event_at,
      })
    }
    if (shipment?.started_webhook_at) {
      out.push({ label: '웹훅 수신', note: 'Delivery Tracker → 서버', at: shipment.started_webhook_at })
    }
    if (shipment?.started_at) {
      out.push({
        label: '접수 확인',
        note: VIA_NOTE[shipment.started_via ?? ''] ?? '서버 조회로 확인',
        at: shipment.started_at,
      })
    }
  }
  if (stage >= 3 && order) {
    const shipment = log.shipment_id
      ? (order.shipments ?? []).find((s) => s.id === log.shipment_id)
      : (order.shipments ?? []).find((s) => s.status !== 'cancelled' && s.delivered_at)
    if (shipment?.tracker_delivered_event_at) {
      out.push({ label: '택배사 배달완료', note: 'Delivery Tracker 기록 시각', at: shipment.tracker_delivered_event_at })
    }
    if (shipment?.delivered_webhook_at) {
      out.push({ label: '웹훅 수신', note: 'Delivery Tracker → 서버', at: shipment.delivered_webhook_at })
    }
    if (log.shipment_id && shipment?.delivered_at) {
      // 송장 단위 알림: 그 송장의 배달완료 처리. 주문 배송완료는 송장이 모두 배달돼야 찍힌다.
      out.push({
        label: '배달완료 처리',
        note: VIA_NOTE[shipment.delivered_via ?? ''] ?? '서버 조회로 확인',
        at: shipment.delivered_at,
      })
    } else if (order.completed_at) {
      out.push({
        label: '배송완료 처리',
        note: shipment ? (VIA_NOTE[shipment.delivered_via ?? ''] ?? '서버 조회로 확인') : '화면에서 상태 변경',
        at: order.completed_at,
      })
    }
  }
  if (log.kind === 'signup' && profile) {
    if (profile.created_at) out.push({ label: '가입', at: profile.created_at })
    if (profile.phone_first_set_at) {
      out.push({ label: '연락처 저장', note: '처음 저장 → 회원가입 알림톡', at: profile.phone_first_set_at })
    }
  }
  out.push({ label: '발송 요청', note: '서버 → 알리고', at: log.created_at })
  if (log.at_req_at) out.push({ label: '알리고 접수', at: log.at_req_at })
  if (log.at_sent_at) out.push({ label: '카카오 발송', at: log.at_sent_at })
  if (log.at_result_at) out.push({ label: '결과 수신', note: log.result === 'alimtalk' ? '알림톡 도착' : undefined, at: log.at_result_at })
  if (log.at_report_at) out.push({ label: '리포트', at: log.at_report_at })
  if (log.sms_sent_at) out.push({ label: '대체문자 발송', at: log.sms_sent_at })
  return out
}

export function AlimtalkTimeline({ log, profile }: { log: TimelineLog; profile?: TimelineProfile | null }) {
  const list = steps(log, profile)
  return (
    <ol className="space-y-1" aria-label="시간 (초 단위)">
      {list.map((step, i) => (
        <li key={`${step.label}-${i}`} className="grid grid-cols-[7rem_1fr_auto] items-baseline gap-x-2">
          <span className="text-muted">{step.label}</span>
          <span className="font-mono tabular-nums">
            {formatSeconds(step.at)}
            {step.note && <span className="ml-1 font-sans text-muted">· {step.note}</span>}
          </span>
          <span className="font-mono tabular-nums text-muted">{i > 0 ? formatGap(list[i - 1].at, step.at) : ''}</span>
        </li>
      ))}
    </ol>
  )
}
