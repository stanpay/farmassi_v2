"""
RPC `register-tracking` — 송장번호 직접 등록 (관리자·농가 송장 탭 '직접 등록', 엑셀 일괄 등록).

한 주문에 송장을 여러 개 둘 수 있다. 송장마다 어느 주문 상품을 몇 개 담았는지 같이 받는다.

  새 송장   {orderId, carrierId, trackingNumber, items: [{orderItemId, quantity}]}
            → shipments 한 줄 + shipment_items. items 는 1개 이상, 남은 수량 안에서만.
  정정      {orderId, shipmentId, carrierId, trackingNumber, items?}
            → 그 송장의 택배사·번호를 바꾸고 접수 처리를 처음부터 다시 본다(오타 정정).
              items 를 주면 그 송장의 상품 배정을 통째로 바꾼다.

- 같은 주문에 같은 송장번호를 두 번 등록하지 못한다.
- 주문 상태가 입금완료면 '송장 발급 완료'(packing)로 올린다(엑셀을 건너뛴 경우). 알림톡은 여기서
  보내지 않는다. 배송시작 알림톡은 Delivery Tracker 에 택배사 기록(접수)이 뜰 때 송장마다 서버가
  보낸다(shared/shipping_tracking.py). 키가 있으면 등록 직후 한 번 바로 조회해 본다.
- 슈퍼어드민 또는 그 농가 멤버만.
"""
from __future__ import annotations

import re
from typing import Any

import asyncpg

from ..shared import delivery_tracker
from ..shared.shipping_tracking import check_one, ensure_webhook
from ..shared.util import is_admin, is_farm_member
from .types import FnCtx, FnResult, fail, ok

ALLOWED_ORDER_STATUS = {"paid", "packing", "shipping"}

# 정정할 때 접수·배송 처리를 처음부터 다시 보려고 비우는 칸들.
_RESET_TRACKING = """started_at = null, tracker_status = null, tracker_status_name = null,
    tracker_description = null, tracker_event_at = null,
    tracker_checked_at = null, tracker_check_count = 0, tracker_error = null,
    tracker_first_event_at = null, tracker_first_event_name = null, started_via = null,
    started_webhook_at = null, delivered_at = null, delivered_via = null, delivered_webhook_at = null,
    tracker_delivered_event_at = null, tracker_webhook_expires_at = null,
    tracker_webhook_error = null, tracker_webhook_tried_at = null, tracker_webhook_last_at = null"""


class _Invalid(Exception):
    pass


def _parse_items(raw: Any) -> list[tuple[str, int]]:
    """[{orderItemId, quantity}] → [(id, 수량)]. 같은 상품이 두 번 오면 합친다."""
    if not isinstance(raw, list):
        raise _Invalid("담은 상품과 수량을 골라 주세요.")
    merged: dict[str, int] = {}
    for item in raw:
        if not isinstance(item, dict):
            raise _Invalid("상품 목록 형식이 올바르지 않습니다.")
        item_id = str(item.get("orderItemId") or "").strip()
        quantity = item.get("quantity")
        if not item_id or isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
            raise _Invalid("상품마다 1 이상의 수량을 넣어 주세요.")
        merged[item_id] = merged.get(item_id, 0) + quantity
    if not merged:
        raise _Invalid("이 송장에 담은 상품을 하나 이상 골라 주세요.")
    return list(merged.items())


async def _assign_items(conn: asyncpg.Connection, order_id: str, shipment_id: str,
                        items: list[tuple[str, int]]) -> None:
    """그 송장의 상품 배정을 items 로 바꾼다. 남은 수량을 넘으면 _Invalid.

    order_items 를 잠가서 같은 주문에 동시에 등록해도 수량이 넘치지 않게 한다(DB 트리거도 막는다).
    """
    rows = await conn.fetch(
        """select oi.id::text as id, oi.product_name, oi.quantity,
                  coalesce((select sum(si.quantity) from public.shipment_items si
                              join public.shipments s on s.id = si.shipment_id
                             where si.order_item_id = oi.id and s.status <> 'cancelled'
                               and si.shipment_id <> $2), 0)::int as packed
             from public.order_items oi
            where oi.order_id = $1
            order by oi.id
              for update of oi""", order_id, shipment_id)
    by_id = {r["id"]: r for r in rows}
    for item_id, quantity in items:
        row = by_id.get(item_id)
        if not row:
            raise _Invalid("이 주문의 상품이 아닙니다.")
        left = row["quantity"] - row["packed"]
        if quantity > left:
            raise _Invalid(f"{row['product_name']}: 남은 수량은 {left}개입니다 ({quantity}개를 담을 수 없습니다).")
    await conn.execute("delete from public.shipment_items where shipment_id = $1", shipment_id)
    await conn.executemany(
        "insert into public.shipment_items (shipment_id, order_item_id, quantity) values ($1, $2, $3)",
        [(shipment_id, item_id, quantity) for item_id, quantity in items])


async def register_tracking(ctx: FnCtx) -> FnResult:
    if not ctx.user_id:
        return fail("로그인이 필요합니다.", 401)
    order_id = str(ctx.body.get("orderId") or "")
    shipment_id_in = str(ctx.body.get("shipmentId") or "").strip() or None
    carrier_id = str(ctx.body.get("carrierId") or "")
    number = re.sub(r"[\s-]", "", str(ctx.body.get("trackingNumber") or ""))
    if not order_id:
        return fail("주문을 골라 주세요.")
    if carrier_id not in delivery_tracker.CARRIERS:
        return fail("택배사를 골라 주세요.")
    if not re.fullmatch(r"\d{9,14}", number):
        return fail("송장번호는 숫자 9~14자리입니다.")
    # 새 송장은 상품 배정이 필수, 정정은 주면 바꾸고 안 주면 그대로 둔다.
    items: list[tuple[str, int]] | None = None
    if shipment_id_in is None or ctx.body.get("items") is not None:
        try:
            items = _parse_items(ctx.body.get("items"))
        except _Invalid as error:
            return fail(str(error))

    order = await ctx.admin.fetchrow(
        "select id, farm_id, status, order_no from public.orders where id = $1", order_id)
    if not order:
        return fail("주문을 찾을 수 없습니다.", 404)
    allowed = await is_admin(ctx.admin, ctx.user_id) or await is_farm_member(
        ctx.admin, ctx.user_id, str(order["farm_id"]))
    if not allowed:
        return fail("이 주문의 송장을 등록할 권한이 없습니다.", 403)
    if order["status"] not in ALLOWED_ORDER_STATUS:
        return fail(f"이 주문은 송장을 등록할 수 없는 상태입니다 ({order['status']}).")

    provider = delivery_tracker.CARRIERS[carrier_id]["provider"]
    try:
        async with ctx.admin.transaction():
            # 같은 주문의 송장 등록을 한 번에 하나씩 (같은 번호 두 번·수량 초과를 막으려고).
            await ctx.admin.execute("select 1 from public.orders where id = $1 for update", order_id)
            duplicate = await ctx.admin.fetchval(
                """select 1 from public.shipments
                    where order_id = $1 and status <> 'cancelled' and tracking_number = $2
                      and id is distinct from $3::uuid""", order_id, number, shipment_id_in)
            if duplicate:
                raise _Invalid(f"이 주문에 이미 등록한 송장번호입니다 ({number}).")

            if shipment_id_in:
                current = await ctx.admin.fetchrow(
                    """select id, tracking_number, carrier_id from public.shipments
                        where id = $1 and order_id = $2 and status <> 'cancelled'""",
                    shipment_id_in, order_id)
                if not current:
                    raise _Invalid("정정할 송장을 찾을 수 없습니다.")
                changed = current["tracking_number"] != number or current["carrier_id"] != carrier_id
                # 번호·택배사가 바뀔 때만 접수 처리를 처음부터 다시 본다. 상품 배정만 고칠 때는 그대로.
                reset = f", {_RESET_TRACKING}" if changed else ""
                shipment_id = await ctx.admin.fetchval(
                    f"""update public.shipments
                           set provider = $2, carrier_id = $3, tracking_number = $4, status = 'registered',
                               registered_by = $5, requested_at = case when $6 then now() else requested_at end,
                               updated_at = now(){reset}
                         where id = $1 returning id""",
                    shipment_id_in, provider, carrier_id, number, ctx.user_id, changed)
            else:
                shipment_id = await ctx.admin.fetchval(
                    """insert into public.shipments
                         (order_id, provider, carrier_id, tracking_number, status, registered_by,
                          requested_at, request_payload, response_payload)
                       values ($1, $2, $3, $4, 'registered', $5, now(), '{}'::jsonb, '{}'::jsonb)
                       returning id""",
                    order_id, provider, carrier_id, number, ctx.user_id)
            if items is not None:
                await _assign_items(ctx.admin, order_id, str(shipment_id), items)
            if order["status"] == "paid":
                await ctx.admin.execute(
                    "update public.orders set status = 'packing' where id = $1", order_id)
    except _Invalid as error:
        return fail(str(error))

    tracked = "not_configured"
    webhook = "not_configured"
    if delivery_tracker.configured():
        row = await ctx.admin.fetchrow(
            """select id, carrier_id, tracking_number, requested_at, created_at,
                      started_at, delivered_at
                 from public.shipments where id = $1""", shipment_id)
        # 웹훅을 걸고(접수되면 Delivery Tracker 가 알려 줌), 바로 한 번 조회해 본다.
        # 둘 다 덤이다. 실패해도 등록은 이미 저장됐고, 루프가 다시 걸고 다시 본다.
        try:
            webhook = await ensure_webhook(ctx.admin, row)
        except Exception as error:  # noqa: BLE001
            print("등록 직후 웹훅 등록 실패", shipment_id, error)
            webhook = "error"
        try:
            tracked = await check_one(ctx.admin, row, via="register")
        except Exception as error:  # noqa: BLE001
            print("등록 직후 배송 조회 실패", shipment_id, error)
            tracked = "error"
    return ok({"shipmentId": str(shipment_id), "orderNo": order["order_no"],
               "trackingNumber": number, "tracked": tracked, "webhook": webhook})
