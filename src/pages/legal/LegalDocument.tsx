import { Link } from 'react-router-dom'
import { Header } from '../../components/layout/Header'
import { SiteFooter } from '../../components/layout/SiteFooter'
import { BRAND } from '../../config/brand'
import type { ReactNode } from 'react'

export function LegalDocument({
  title,
  updatedLabel,
  children,
}: {
  title: string
  updatedLabel?: string
  children: ReactNode
}) {
  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col">
        <Header title={title} showBack backTo="/" />
        <article className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:px-6">
          <p className="text-sm text-muted">
            {BRAND.serviceName} · {BRAND.companyName}
            {updatedLabel ? ` · ${updatedLabel}` : null}
          </p>
          <div className="mt-6 space-y-6 text-sm leading-6 text-gray-800">{children}</div>
          <p className="mt-10 text-xs text-muted">
            <Link to="/" className="underline-offset-2 hover:underline">
              홈으로
            </Link>
            {' · '}
            <Link to="/terms" className="underline-offset-2 hover:underline">
              이용약관
            </Link>
            {' · '}
            <Link to="/privacy" className="underline-offset-2 hover:underline">
              개인정보 처리방침
            </Link>
          </p>
        </article>
        <SiteFooter />
      </div>
    </div>
  )
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-gray-900">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  )
}
