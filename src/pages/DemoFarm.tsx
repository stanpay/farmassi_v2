import { Navigate } from 'react-router-dom'
import { isOrderCreateDemoConfigured } from '../lib/demoOrderCreate'
import { DemoFarmLayout } from '../lib/farmWorkspace'

/** 공개 농가 어드민 데모. 로그인 없이 `/demo/*` 를 둘러본다. */
export function DemoFarmGate() {
  if (!isOrderCreateDemoConfigured()) {
    return <Navigate to="/" replace />
  }
  return <DemoFarmLayout />
}
