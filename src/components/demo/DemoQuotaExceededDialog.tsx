import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { API_ERROR_EVENT } from '../../lib/apiClient'
import {
  DEMO_QUOTA_EXCEEDED_MESSAGE,
  isDemoQuotaExceededMessage,
} from '../../lib/demoOrderCreate'

/** 데모 RPC 횟수 소진 시 화면 중앙 팝업. */
export function DemoQuotaExceededDialog() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onError(event: Event) {
      const detail = (event as CustomEvent<string>).detail
      if (isDemoQuotaExceededMessage(detail)) setOpen(true)
    }
    window.addEventListener(API_ERROR_EVENT, onError)
    return () => window.removeEventListener(API_ERROR_EVENT, onError)
  }, [])

  function close() {
    setOpen(false)
  }

  return (
    <ConfirmDialog
      open={open}
      title="데모 이용 안내"
      description={DEMO_QUOTA_EXCEEDED_MESSAGE}
      confirmLabel="확인"
      cancelLabel={null}
      onConfirm={close}
      onCancel={close}
    />
  )
}
