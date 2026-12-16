# `shipments` — 송장

송장(택배 상자) 한 건. **주문 하나에 송장이 여러 개** 붙을 수 있다(상자를 나눠 보낼 때).
어느 송장에 어느 주문 상품이 몇 개 들었는지는 [shipment_items](#shipment_items) 에 둔다.

- 등록: `register-tracking` 이 송장을 덮어쓰지 않고 추가한다. 담은 상품·수량을 같이 받는다(남은 수량 안에서).
  `shipmentId` 를 주면 그 송장만 정정한다.
- 추적: 접수(`started_at`)·배달완료(`delivered_at`)는 송장마다 따로 처리하고, 배송시작·배송완료 알림톡도
  송장마다 나간다(`alimtalk_logs.shipment_id`).
- 주문 상태: 살아 있는(취소 아닌) 송장이 모두 배달완료일 때만 주문이 배송완료(`completed`)가 된다.

`request_payload`·`response_payload` 를 남기는 이유는 우체국 API 가 실패했을 때
무엇을 보냈는지 알아야 다시 보낼 수 있기 때문이다.

`status`: `draft` → `requested` → `done`. `tracking_number` 는 접수가 끝나야 나온다.

관련 문서: [orders](orders.md) · [products](products.md)

## 컬럼

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | uuid | 아니오 | `gen_random_uuid()` |  |
| `order_id` | uuid | 아니오 |  |  |
| `provider` | text | 아니오 | `'kpost'::text` |  |
| `status` | text | 아니오 | `'draft'::text` |  |
| `tracking_number` | text | 예 |  |  |
| `request_payload` | jsonb | 예 |  |  |
| `response_payload` | jsonb | 예 |  |  |
| `requested_at` | timestamptz | 예 |  |  |
| `created_at` | timestamptz | 아니오 | `now()` |  |
| `updated_at` | timestamptz | 아니오 | `now()` |  |

## 외래키

| 컬럼 | 참조 |
|---|---|
| `order_id` | `orders.id` |

## 제약

- `shipments_status_check` — `CHECK ((status = ANY (ARRAY['draft'::text, 'requested'::text, 'printed'::text, 'cancelled'::text])))`

## 인덱스

- `shipments_order_id_idx`
- `shipments_pkey`

## RLS 정책

| 정책 | 대상 | 조건 |
|---|---|---|
| `shipments_admin_write` | ALL | `private.is_admin()` |
| `shipments_select` | SELECT | `(private.is_admin() OR (EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = shipments.order_id) AND private.is_farm_member(o.farm_id)))))` |

## 정의

- [`supabase/migrations/20260817000001_init_farmassi.sql`](../../supabase/migrations/20260817000001_init_farmassi.sql)

## 쓰는 곳

- [`server-py/app/functions/kpost_shipment.py`](../../server-py/app/functions/kpost_shipment.py)

## shipment_items

송장 ↔ 주문 상품, 수량 분할 허용. 마이그레이션 `supabase/migrations/20261216000000_shipment_items.sql`.

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| `id` | uuid | 아니오 |  |
| `shipment_id` | uuid | 아니오 | `shipments.id`, 송장을 지우면 같이 지워짐 |
| `order_item_id` | uuid | 아니오 | `order_items.id` |
| `quantity` | integer | 아니오 | 1 이상 |
| `created_at` | timestamptz | 아니오 |  |

- `unique (shipment_id, order_item_id)`
- 트리거 `shipment_items_quantity`: 한 주문 상품을 살아 있는 송장들에 담은 합이 주문 수량을 넘으면 거부
- RLS: 쓰기 슈퍼어드민, 읽기 슈퍼어드민·그 농가 멤버 (shipments 와 같음)
- 마이그레이션 때 송장이 하나뿐인 주문은 주문 상품 전부를 그 송장에 채웠다
