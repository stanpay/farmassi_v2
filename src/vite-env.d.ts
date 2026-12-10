/// <reference types="vite/client" />

/** 빌드 시점에 vite 가 넣는 값 (vite.config.ts 의 define). */
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string

interface ImportMetaEnv {
  readonly VITE_SITE_URL: string
  readonly VITE_API_URL: string
  readonly VITE_PUBLIC_UPLOAD_BASE: string
  readonly VITE_KAKAO_JS_KEY: string
  /** 카카오 픽셀 Track ID. 비우면 픽셀 이벤트 미전송. */
  readonly VITE_KAKAO_PIXEL_ID?: string
  readonly VITE_VAPID_PUBLIC_KEY: string
  /** 로컬 개발 전용. true 면 카카오/API 없이 관리자로 들어간다. */
  readonly VITE_DEV_BYPASS_AUTH?: string
  /** 배포 데모 orders/new 용. 서버 ORDER_CREATE_DEMO_TOKEN 과 동일. 없으면 데모 가드 비활성. */
  readonly VITE_ORDER_CREATE_DEMO_TOKEN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
