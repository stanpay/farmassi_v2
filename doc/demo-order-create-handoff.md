# 공개 농가 어드민 데모 — 배포 반영 요청

공개 사이트는 **farmassi.kr**, API는 **자체 서버**(`api.shop.lkim.me`)입니다.

```
브라우저 ── https://www.farmassi.kr ──► 프론트 (Vercel 또는 자체 정적 배포)
         └─ https://api.shop.lkim.me ──► nginx ──► server-py (launchd)
```

API는 `deploy/me.lkim.farmassi-api.plist` 기준으로  
`server/.env` 를 읽어 뜹니다 (`ProgramArguments` 두 번째 인자).

## 데모 URL (공개 주소)

| 경로 | 역할 |
|---|---|
| `https://www.farmassi.kr/demo` | 진입 → **`/demo/orders/new`** 로 리다이렉트 |
| `/demo/orders/new` | 주문 직접작성 (메시지 변환 RPC) |
| `/demo/delivery` 등 | 송장·입금·고객 등 농가 어드민 둘러보기 (더미/세션 데이터) |
| `/demo/store` | 가상 농가 **햇살과원** 스토어 (실상품 우선, 없으면 fixture) |

(`https://farmassi.kr/demo` 동일.)  
백엔드 API는 `https://api.shop.lkim.me` 입니다.

로그인 없이 농가 어드민·스토어를 둘러보기용입니다.  
사이드/하단 네비와 「주문 직접작성」 CTA로 이동하고, 일부 화면에는 기능 문의 배너가 있습니다.  
**주문 메시지 변환·주소 RPC만** 데모 토큰이 필요합니다.  
주문 저장은 DB가 아니라 브라우저 `sessionStorage` 만 사용합니다.

## 왜 토큰·한도가 필요한가

데모는 로그인 JWT가 없습니다. 변환·주소 RPC는 비용/외부 API를 칩니다.

| RPC | 비용/외부 | 데모 한도 버킷 |
|---|---|---|
| `parse-order-messages` | Claude | parse (공유) |
| `match-farm-products` | Claude | parse (공유) |
| `epost-address` | 우체국 Open API | address (공유) |
| `juso-building` | 도로명주소 API | address (공유) |

보호는 코드에 이미 있습니다 (`server-py/app/demo_order_auth.py`).

1. **공유 Bearer** — `ORDER_CREATE_DEMO_TOKEN` 과 일치할 때만 위 네 RPC 허용  
2. **IP 횟수 한도** — 시간 리셋 없음. 클라이언트 IP당 **누적 횟수**(API 프로세스 재시작 시 초기화)  
   - parse 버킷: 기본 **10회**/IP (`ORDER_CREATE_DEMO_LIMIT_PARSE`) — parse+match 합산  
   - address 버킷: 기본 **60회**/IP (`ORDER_CREATE_DEMO_LIMIT_ADDRESS`) — epost+juso 합산  
3. 횟수 소진 시 HTTP 429 + `데모 호출 횟수를 모두 사용했습니다.` → 프론트 **중앙 팝업** (`DemoQuotaExceededDialog`)

`create-farm-orders` 등 쓰기는 데모 토큰으로 **열리지 않습니다**.  
한도 env는 선택입니다. **토큰만 넣으면 위 기본값이 적용**됩니다.

코드는 `main` 에 있습니다.

- API: `server-py/app/demo_order_auth.py`, `server-py/app/main.py`
- 프론트: `src/lib/demoOrderCreate.ts`, `src/lib/demoFarmOrders.ts`, `src/pages/DemoFarm.tsx`, `src/lib/farmWorkspace.tsx` (데모 셸), `src/components/demo/DemoFeatureInquiryBanner.tsx`

## 요청 작업

### 1) API — `server/.env` (필수)

운영 머신 git 밖 `server/.env` 에 추가 후 **API 재시작**:

```bash
ORDER_CREATE_DEMO_TOKEN=<시크릿>
```

한도 덮어쓰기 (선택, 안 넣으면 기본값):

| 변수 | 기본 | 의미 |
|---|---|---|
| `ORDER_CREATE_DEMO_LIMIT_PARSE` | `10` | IP당 누적, parse+match **합산** |
| `ORDER_CREATE_DEMO_LIMIT_ADDRESS` | `60` | IP당 누적, epost+juso **합산** |

`server-py` 최신 `main` pull 후 재기동.  
launchd 예: `deploy/me.lkim.farmassi-api.plist` → `run.sh` + `server/.env`.

토큰 값은 저장소에 커밋하지 않습니다. 요청자가 안전한 경로로 전달합니다.  
별도 nginx rate limit 설정은 **불필요**합니다 (앱 메모리 한도).

### 2) 프론트 — 빌드 시 `VITE_*` (필수)

Vite는 **빌드 시점**에 env를 박습니다. **공개 URL이 farmassi.kr(Vercel)이면** 프로젝트 Environment Variables에 넣고 재배포합니다. 자체 정적 배포면 `npm run build` 전에 넣고 평소 경로(예: `/opt/homebrew/var/www/shop`)에 올립니다.

```bash
VITE_ORDER_CREATE_DEMO_TOKEN=<API ORDER_CREATE_DEMO_TOKEN 과 동일>
```

이 값이 없으면 `/demo` 가드가 꺼져 **`/`로 리다이렉트**됩니다 (로그인 시트가 아님).  
API만 넣고 프론트 빌드에 안 넣어도 변환은 실패합니다(Bearer 없음).

**두 값은 반드시 동일 문자열.**

### 3) 하지 않아도 되는 것

- nginx location 추가 — `/rpc/{name}` 그대로
- DB 마이그레이션 / RLS 변경
- 데모 주문을 DB에 insert

## 확인

```bash
export ORDER_CREATE_DEMO_TOKEN='…'   # server/.env 와 동일

# 허용 RPC — 401 "로그인이 필요합니다" 가 나오면 env/재시작 미반영
curl -sS -o /tmp/demo-parse.json -w '%{http_code}\n' \
  https://api.shop.lkim.me/rpc/parse-order-messages \
  -H "Authorization: Bearer $ORDER_CREATE_DEMO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"text":"테스트 김민수 010-1234-5678 서울 강남구 테헤란로 1"}'

# 쓰기 RPC — 403 "데모로 사용할 수 없는 API입니다."
curl -sS -w '\n%{http_code}\n' \
  https://api.shop.lkim.me/rpc/create-farm-orders \
  -H "Authorization: Bearer $ORDER_CREATE_DEMO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"farmId":"demo","orders":[]}'
```

브라우저:

1. `/demo` → `/demo/orders/new` 로 이동, 로그인 시트 없음
2. 샘플 붙여넣기 → 「카드로 변환」 동작
3. 네비/CTA로 송장·입금 등 둘러보기, `/demo/store` 스토어 열림

## 완료 기준

- [ ] `server/.env` 에 `ORDER_CREATE_DEMO_TOKEN` + API 재시작 (`server-py` 최신)
- [ ] 프론트(Vercel env 또는 자체 빌드)에 `VITE_ORDER_CREATE_DEMO_TOKEN`(동일 값) 반영·재배포
- [ ] curl/브라우저로 변환 401 아님
- [ ] `create-farm-orders` 데모 토큰으로 403
- [ ] (선택) 횟수 소진 시 `데모 호출 횟수를 모두 사용했습니다.` 표시
- [ ] `/demo` → `/demo/orders/new`, `/demo/store` 정상
