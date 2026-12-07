# 주문 추가 공개 데모 — 자체 배포 반영 요청

공개 사이트는 **farmassi.kr**, API·빌드 반영은 **자체 서버** 기준입니다.

```
브라우저 ── https://www.farmassi.kr ──► 프론트 (자체 배포본)
         └─ https://api.shop.lkim.me ──► nginx ──► server-py (launchd)
```

API는 `deploy/me.lkim.farmassi-api.plist` 기준으로  
`server/.env` 를 읽어 뜹니다 (`ProgramArguments` 두 번째 인자).

## 데모 URL (공개 주소)

```
https://www.farmassi.kr/demo
```

→ 기본 진입 **송장 직접작성** (`/demo/delivery/manual`). 네비의 송장은 목록(`/demo/delivery`)입니다. 하단·사이드 네비로 주문·입금·고객 등 농가 어드민 화면을 둘러볼 수 있습니다.  
(`https://farmassi.kr/demo` 동일.)  
예전 긴 `/admin/farms/<uuid>/orders/new` 는 `/demo/orders/new` 로 리다이렉트됩니다.  
백엔드 API는 계속 `https://api.shop.lkim.me` 입니다.

로그인 없이 더미 데이터로 둘러보기용입니다. 주문 메시지 변환 RPC만 데모 토큰이 필요합니다.  
주문 저장은 DB가 아니라 브라우저 `sessionStorage` 만 사용합니다.

## 왜 토큰이 필요한가

데모는 로그인 JWT가 없습니다. 변환·주소 RPC는 비용/외부 API를 칩니다.

| RPC | 비용/외부 |
|---|---|
| `parse-order-messages` | Claude |
| `match-farm-products` | Claude |
| `epost-address` | 우체국 Open API |
| `juso-building` | 도로명주소 API |

공유 Bearer + IP 한도로만 이 네 개를 엽니다.  
`create-farm-orders` 등 쓰기는 데모 토큰으로 **열리지 않습니다**.

코드는 `main` 에 있습니다  
(`feat: 특정 농가 orders/new 를 로그인 없이 공개 데모로 연다`).

- API: `server-py/app/demo_order_auth.py`, `server-py/app/main.py`
- 프론트: `src/lib/demoOrderCreate.ts` 등

## 요청 작업

### 1) API — `server/.env` (필수)

운영 머신 git 밖 `server/.env` 에 추가 후 **API 재시작**:

```bash
ORDER_CREATE_DEMO_TOKEN=<시크릿>
```

선택 (기본값 있음):

| 변수 | 기본 | 의미 |
|---|---|---|
| `ORDER_CREATE_DEMO_LIMIT_PARSE` | `10` | IP당 1시간 parse+match |
| `ORDER_CREATE_DEMO_LIMIT_ADDRESS` | `60` | IP당 1시간 epost+juso |

`server-py` 최신 `main` pull 후 재기동.  
launchd 예: `deploy/me.lkim.farmassi-api.plist` → `run.sh` + `server/.env`.

토큰 값은 저장소에 커밋하지 않습니다. 요청자가 안전한 경로로 전달합니다.

### 2) 프론트 — 빌드 시 `VITE_*` (필수)

Vite는 **빌드 시점**에 env를 박습니다. 정적 파일을 nginx에 올릴 때:

```bash
VITE_ORDER_CREATE_DEMO_TOKEN=<API ORDER_CREATE_DEMO_TOKEN 과 동일>
```

을 넣고 `npm run build` 한 뒤 평소처럼 `/opt/homebrew/var/www/shop` (또는 운영 정적 경로)에 배포합니다.

이 값이 없으면 데모 가드가 켜지지 않아 로그인 시트가 뜹니다.  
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

브라우저: 데모 URL → 로그인 시트 없음 → 샘플 붙여넣기 → 「카드로 변환」 동작.

## 완료 기준

- [ ] `server/.env` 에 `ORDER_CREATE_DEMO_TOKEN` + API 재시작 (`server-py` 최신)
- [ ] 프론트 빌드에 `VITE_ORDER_CREATE_DEMO_TOKEN`(동일 값) 넣고 정적 배포
- [ ] curl/브라우저로 변환 401 아님
- [ ] `create-farm-orders` 데모 토큰으로 403
