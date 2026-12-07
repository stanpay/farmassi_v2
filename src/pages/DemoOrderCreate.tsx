import { Navigate } from 'react-router-dom'
import {
  DEMO_FARM,
  DEMO_ORDER_CREATE_PATH,
  isOrderCreateDemoConfigured,
} from '../lib/demoOrderCreate'
import { DemoOrderCreateLayout } from '../lib/farmWorkspace'
import { FarmOrderCreate } from './farm/OrderCreate'

/** 공개 데모 `/demo` — 로그인·농가 URL 없이 주문 추가만 체험. */
export function DemoOrderCreatePage() {
  if (!isOrderCreateDemoConfigured()) {
    return <Navigate to="/" replace />
  }

  return (
    <DemoOrderCreateLayout farm={DEMO_FARM} basePath={DEMO_ORDER_CREATE_PATH}>
      <FarmOrderCreate />
    </DemoOrderCreateLayout>
  )
}
