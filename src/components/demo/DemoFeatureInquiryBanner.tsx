import { Link } from 'react-router-dom'
import { Mail, Phone } from 'lucide-react'
import { BRAND } from '../../config/brand'
import { DEMO_FARM, DEMO_STORE_PATH } from '../../lib/demoOrderCreate'
import { digitsOnly } from '../../lib/phone'

/** 데모(`/demo`)에서 실제 도입 문의를 유도한다. */
export function DemoFeatureInquiryBanner() {
  const tel = digitsOnly(BRAND.contactPhone)
  const mailHref = `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(
    `[${BRAND.serviceName}] 서비스 이용 문의`,
  )}`

  return (
    <aside className="rounded-2xl border border-primary/20 bg-primary-light/40 px-4 py-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-gray-900">{DEMO_FARM.name} 데모입니다</p>
        <p className="mt-1 text-xs text-muted leading-relaxed">
          메뉴로 송장·주문·입금·고객 등 농가 관리 화면을 둘러보고,{' '}
          <Link to={DEMO_STORE_PATH} className="font-medium text-primary underline underline-offset-2">
            소비자 스토어
          </Link>
          도 볼 수 있습니다. 데이터는 이 브라우저 더미이며, 일부 저장·연동은 동작하지 않을 수
          있습니다. 실제 도입은 문의해 주세요.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <a
          href={mailHref}
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-semibold text-white hover:opacity-95"
        >
          <Mail className="size-4 shrink-0" aria-hidden />
          이메일 문의
        </a>
        {tel ? (
          <a
            href={`tel:${tel}`}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary bg-white px-3 text-sm font-semibold text-primary hover:bg-primary-light/50"
          >
            <Phone className="size-4 shrink-0" aria-hidden />
            전화 문의
          </a>
        ) : null}
      </div>
      <p className="text-[11px] text-muted">
        {BRAND.contactEmail}
        {BRAND.contactPhone ? ` · ${BRAND.contactPhone}` : ''}
      </p>
    </aside>
  )
}
