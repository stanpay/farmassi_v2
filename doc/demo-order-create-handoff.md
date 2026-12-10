# 공개 농가 어드민 데모 — 배포 반영 요청

공개 URL **https://www.farmassi.kr/demo** 가 로그인 없이 돌아가려면  
**API 토큰 + 프론트 빌드에 동일 토큰**이 필요합니다. 코드는 이미 `main` 에 있습니다.

```
브라우저 ── https://www.farmassi.kr ──► 프론트 (자체 정적 배포)
         └─ https://api.shop.lkim.me ──► nginx ──► server-py (launchd)
```

API는 `deploy/me.lkim.farmassi-api.plist` 기준, `ProgramArguments` 두 번째 인자인  
`server/.env`(git 밖)를 읽고 뜹니다.

---

## 0. 적용 순서 (이 문서 수신자)

1. 프론트·`server-py` **최신 `main` pull**
2. `server/.env` 에 `ORDER_CREATE_DEMO_TOKEN` 추가 (§2) → **API 재시작**
3. 같은 값으로 프론트 빌드에 `VITE_ORDER_CREATE_DEMO_TOKEN` 넣고 **정적 재배포** (§3)
4. curl 로 401/403 확인 (§4) → 브라우저 `/demo` 확인

nginx location·DB·마이그레이션은 **불필요**합니다.

토큰은 저장소에 커밋하지 않습니다.  
예: `openssl rand -hex 32` 로 하나 만들어 API·프론트에 **동일하게** 넣습니다.

---

## 1. 무엇이 열리는지 (배경)

| 경로 | 역할 |
|---|---|
| `https://www.farmassi.kr/demo` | → **`/demo/orders/new`** 로 이동 |
| `/demo/orders/new` | 주문 직접작성 (메시지 변환 RPC) |
| `/demo/delivery` 등 | 송장·입금·고객 등 둘러보기 (더미/`sessionStorage`) |
| `/demo/store` | 가상 농가 **햇살과원** 스토어 |

둘러보기 자체는 로그인 불필요. **변환·주소 RPC만** Bearer 데모 토큰 + IP 횟수 한도.  
주문 저장은 DB insert 없음(`sessionStorage`).  
`/demo` 경로에서는 프론트가 **라이브 DB `/query`·스토리지를 호출하지 않는다**(상품·주문·농가는 fixture).

허용 RPC (그 외 쓰기 RPC는 데모 토큰으로 **403**):

| RPC | 비용/외부 | 한도 버킷 |
|---|---|---|
| `parse-order-messages` | Claude | parse (공유) |
| `match-farm-products` | Claude | parse (공유) |
| `epost-address` | 우체국 | address (공유) |
| `juso-building` | 도로명주소 | address (공유) |

한도 (코드 기본값, env로 덮어쓰기 가능):

- parse 버킷: IP당 **누적 10회** (`ORDER_CREATE_DEMO_LIMIT_PARSE`) — 시간 리셋 없음, **API 재시작 시 초기화**
- address 버킷: IP당 **누적 60회** (`ORDER_CREATE_DEMO_LIMIT_ADDRESS`)
- 소진 시 429 + `데모 호출 횟수를 모두 사용했습니다.` → 프론트 중앙 팝업

구현: `server-py/app/demo_order_auth.py`, `server-py/app/main.py`  
프론트: `src/lib/demoOrderCreate.ts`, `src/components/demo/DemoQuotaExceededDialog.tsx` 등

---

## 2. API — `server/.env` (필수)

```bash
ORDER_CREATE_DEMO_TOKEN=<시크릿>
```

선택 (안 넣으면 기본 10 / 60):

| 변수 | 기본 | 의미 |
|---|---|---|
| `ORDER_CREATE_DEMO_LIMIT_PARSE` | `10` | IP당 누적, parse+match **합산** |
| `ORDER_CREATE_DEMO_LIMIT_ADDRESS` | `60` | IP당 누적, epost+juso **합산** |

추가 후 **반드시 API 재시작** (launchd `me.lkim.farmassi-api`).  
env만 고치고 안 내리면 401이 납니다.  
별도 nginx rate limit 설정은 없습니다(프로세스 메모리 카운터).

---

## 3. 프론트 — 빌드 시 `VITE_*` (필수, 값 일치)

Vite는 **빌드 시점**에 env를 넣습니다. 공개 사이트는 **자체 정적 배포**입니다.

```bash
# API ORDER_CREATE_DEMO_TOKEN 과 동일
export VITE_ORDER_CREATE_DEMO_TOKEN='…'
npm run build
# 평소 경로로 배포 (예)
rsync -a --delete dist/ /opt/homebrew/var/www/shop/
```

운영에서 `farmassi.kr` 정적 루트가 위와 다르면 **평소 쓰는 경로**에 올리면 됩니다.

- 없으면 `/demo` → **`/`로 리다이렉트** (로그인 시트 아님)
- API만 넣고 빌드에 안 넣으면 변환 시 Bearer 없어 실패
- **두 값은 반드시 동일 문자열**
- env 변경 시 **다시 build + 정적 배포** 해야 반영됩니다

---

## 4. 확인

```bash
export ORDER_CREATE_DEMO_TOKEN='…'   # server/.env 와 동일

# 허용 RPC — 401 "로그인이 필요합니다" → env/재시작 미반영
# (성공 시 Claude 1회·parse 한도 1회 소모)
curl -sS -o /tmp/demo-parse.json -w '%{http_code}\n' \
  https://api.shop.lkim.me/rpc/parse-order-messages \
  -H "Authorization: Bearer $ORDER_CREATE_DEMO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"text":"테스트 홍길동 010-2000-0001 별나라시 구름구 무지개로 12"}'

# 쓰기 RPC — 403 "데모로 사용할 수 없는 API입니다."
curl -sS -w '\n%{http_code}\n' \
  https://api.shop.lkim.me/rpc/create-farm-orders \
  -H "Authorization: Bearer $ORDER_CREATE_DEMO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"farmId":"demo","orders":[]}'
```

브라우저 (프론트 빌드·배포 반영 후):

1. `/demo` → `/demo/orders/new`, 로그인 시트 없음
2. 샘플 붙여넣기 → 「카드로 변환」 동작
3. `/demo/store` 등 둘러보기 가능

---

## 5. 완료 기준

- [ ] `server-py` 최신 `main` + `server/.env` 에 `ORDER_CREATE_DEMO_TOKEN` + **API 재시작**
- [ ] 프론트 빌드에 `VITE_ORDER_CREATE_DEMO_TOKEN`(동일 값) + **정적 재배포**
- [ ] curl: parse 401 아님 / `create-farm-orders` 403
- [ ] 브라우저: `/demo` → 주문 직접작성, 변환 동작
