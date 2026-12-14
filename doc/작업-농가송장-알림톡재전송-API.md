# 농가 송장 「알림톡 재전송」 — API 반영

작업일: 2026-12-14  
상태: **레포 코드는 있음 / 운영·dev API 프로세스에 새 코드가 올라가야 함**

env 없음. **Python 1개 + API 재시작 + 로그 SELECT 정책 1개.**

---

## 왜 필요한가

농가 워크스페이스에 `/admin/farms/:farmId/kakao` (카카오톡) 페이지를 넣었다. 수동 발송·재전송·자기 농가 로그. 템플릿 관리·배송 웹훅·회원가입 알림은 슈퍼 전역 `/admin/kakao` 만.  
송장 배송중 탭 **알림톡 재전송**과 이 페이지의 발송은 모두 `POST /rpc/alimtalk-manual` 이다.

이 RPC는 원래 **슈퍼어드민만** 통과했다. 일반 어드민(농가 멤버)이 버튼을 누르면 프론트가 있어도 **403** 이다.

권한만 바꿨다. 발송 로직·알리고 키·템플릿은 그대로다.

---

## 서버에 올릴 파일

| 경로 | 내용 |
|---|---|
| `server-py/app/functions/alimtalk_manual.py` | `_authorize`: 슈퍼는 전부, 농가 멤버는 자기 농가 주문만 |
| `doc/alimtalk/sql/apply-alimtalk-logs-farm-members.sql` | 멤버가 자기 농가 `alimtalk_logs` 를 읽게 |

`register-tracking` 은 원래부터 농가 멤버 허용이라 이번 범위 아님.

---

## 권한 (반영 후)

| 주체 | templates | 주문 알림 prepare/send (order_done·tracking·delivered) | 회원가입(signup) · 다른 농가 주문 |
|---|---|---|---|
| 슈퍼어드민 | O | O | O |
| 그 주문의 `farm_members` | O | O | X (403) |
| 그 외 | 403 | 403 | 403 |

농가 멤버가 로그 재전송을 치는 경우: 그 로그의 `farm_id` 가 자기 농가이고 signup 이 아닐 때만.

---

## 적용 방법

대상: 프론트가 붙는 FastAPI (`api.shop.lkim.me`, `dev.api.farmassi.kr` 등).  
**꺼졌다 켜기만 하면 안 된다.** 디스크의 `alimtalk_manual.py` 가 새 내용이어야 하고, 그다음 프로세스가 그 파일을 읽어야 한다.

1. 이 커밋이 들어간 코드가 API 호스트에 있게 한다 (git pull 등, 기존 배포와 동일).
2. API 재시작.
3. 프론트가 붙는 Postgres 에 로그 읽기 정책:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f doc/alimtalk/sql/apply-alimtalk-logs-farm-members.sql
```

정책 없으면 농가 카카오톡 페이지에서 발송은 돼도 **로그가 0건**이다 (`alimtalk_logs` 는 슈퍼만 SELECT).

로컬 launchd 예시 (루트 README와 같음):

```bash
launchctl kickstart -k gui/$(id -u)/me.lkim.farmassi-api
```

운영 VM이면 그쪽에서 `server-py` 를 띄우는 방식 그대로 재시작한다. 옛 프로세스를 재시작만 하면 옛 권한 그대로다.

---

## 확인

1. 슈퍼가 `/admin/kakao` · 전역 송장 재전송 — 이전과 같아야 한다.
2. 일반 어드민으로 `/admin/farms/:farmId/kakao` → **수동 발송** → 자기 농가 주문 알림톡. 로그가 보여야 한다.
3. `/admin/farms/:farmId/delivery` → **배송중** → **알림톡 재전송** → 403이 아니어야 한다.
4. 다른 농가 `orderId` 로 같은 RPC를 치면 403 `"이 주문의 알림톡을 보낼 권한이 없습니다."`

프론트만 올리고 API를 안 올리면 2번은 계속 `"관리자만 사용할 수 있습니다."` (옛 메시지).

---

## 프론트만으로 되는 것 (이 문서 범위 밖)

출고일 표시, 송장 탭(전체/접수/대기/배송중), 상태 셀렉트, 추적 줄, 송장 직접 등록, 농가 경로 송장 직접작성.  
직접 등록은 기존 `register-tracking`(농가 멤버 허용)이라 API 추가 수정 없음.

---

## 하지 않은 것

- 농가에 템플릿 관리·배송 웹훅 화면
- 택배사(`carrier_id`) 농가 설정 UI
