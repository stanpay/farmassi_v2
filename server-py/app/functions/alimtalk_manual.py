"""
RPC `alimtalk-manual` — 알림톡 수동 발송·재전송.

슈퍼는 전부. 농가 멤버는 자기 농가 주문(주문완료·배송시작·배송완료)만.

쓰임: 발송 실패 시 다시 보내기, 관리자가 직접 시험해 보기.

  action=templates  보낼 수 있는 템플릿(종류·코드·본문·버튼·변수)
  action=prepare    {kind, orderId | userId | logId, shipmentId?} → 자동으로 채운 변수와 받는 사람,
                    배송 알림이면 그 주문의 송장 목록(shipments)도 준다
  action=send       {kind, orderId | userId, variables, shipmentId?, resendOf?} → 발송

배송시작·배송완료는 송장 단위다. shipmentId 를 주면 그 송장의 번호·담긴 상품으로 채우고 기록에도 남긴다.
재전송은 원래 로그의 송장을 그대로 쓴다.

지키는 것:
  - 템플릿 본문은 바꿀 수 없다. 고칠 수 있는 건 변수 값뿐이다 (check_variables).
  - 받는 번호와 발신 채널(senderkey)은 요청에서 받지 않고 서버가 주문·프로필에서 정한다.
    주문·회원이 없는 로그(시험 발송, 주문 삭제)의 재전송은 그 로그에 남은 번호로 보낸다.
  - 같은 주문·종류를 이미 보냈어도 보낸다(force). 누가 보냈는지·원래 로그를 남긴다.
  - DEV_TEST_TOOLS=1(dev)·ALIMTALK_ALLOWED_PHONES·알리고 키 없음(운영 꺼짐) 규칙은 그대로 따른다.
"""
from __future__ import annotations

from typing import Any

from ..shared.alimtalk import (
    ORDER_KINDS, SHIPPING_KINDS, TEMPLATES, check_variables, extract_variables, normalize_phone, order_payload,
    send_alimtalk, signup_payload, template_code, template_variables,
)
from ..shared.util import is_admin, is_farm_member
from .types import FnCtx, FnResult, fail, ok


def _mask(phone: str | None) -> str | None:
    digits = normalize_phone(phone)
    if not digits:
        return None
    return f"{digits[:3]}-****-{digits[-4:]}"


def _templates() -> list[dict[str, Any]]:
    return [
        {"kind": kind, "name": tpl["name"], "code": template_code(kind), "content": tpl["content"],
         "buttons": [b["name"] for b in tpl["buttons"]], "variables": template_variables(kind),
         "target": "user" if kind == "signup" else "order"}
        for kind, tpl in TEMPLATES.items()
    ]


LOG_COLUMNS = "id, kind, order_id, user_id, farm_id, phone, message, shipment_id"


def _has_target(log: Any) -> bool:
    return bool(log["user_id"]) if log["kind"] == "signup" else bool(log["order_id"])


async def _log_payload(ctx: FnCtx, log: Any) -> dict[str, Any]:
    """주문·회원이 없는 로그를 다시 보낼 때: 그 로그의 번호·농가로, 변수는 보냈던 본문에서."""
    if not normalize_phone(log["phone"]):
        return {"skipped": "이 로그에는 받는 번호가 없어 다시 보낼 수 없습니다."}
    farm = None
    if log["farm_id"]:
        farm = await ctx.admin.fetchrow(
            "select name, aligo_sender_key from public.farms where id = $1", log["farm_id"])
    names = template_variables(log["kind"])
    found = extract_variables(log["kind"], log["message"]) or {}
    return {"phone": log["phone"], "name": None,
            "variables": {n: found.get(n, "") for n in names},
            "sender_key": farm["aligo_sender_key"] if farm else None,
            "order_id": None, "order_no": None, "user_id": None,
            "farm_id": str(log["farm_id"]) if log["farm_id"] else None,
            "farm_name": farm["name"] if farm else None, "from_log": True}


async def _shipments(ctx: FnCtx, order_id: str | None) -> list[dict[str, Any]]:
    """수동 발송에서 고를 송장들 (취소 제외, 등록순)."""
    if not order_id:
        return []
    rows = await ctx.admin.fetch(
        """select s.id::text as id, s.carrier_id, s.tracking_number, s.started_at, s.delivered_at,
                  coalesce((select string_agg(oi.product_name || ' ×' || si.quantity, ', ' order by si.quantity desc, oi.product_name)
                              from public.shipment_items si
                              join public.order_items oi on oi.id = si.order_item_id
                             where si.shipment_id = s.id), '') as items
             from public.shipments s
            where s.order_id = $1 and s.status <> 'cancelled'
            order by s.created_at""", order_id)
    return [{"id": r["id"], "carrierId": r["carrier_id"], "trackingNumber": r["tracking_number"],
             "items": r["items"], "started": r["started_at"] is not None,
             "delivered": r["delivered_at"] is not None} for r in rows]


async def _payload(ctx: FnCtx, kind: str, order_id: str | None, user_id: str | None,
                   *, allow_missing: bool, shipment_id: str | None = None) -> dict[str, Any]:
    if kind == "signup":
        if not user_id:
            return {"skipped": "회원가입 안내는 받을 회원을 골라야 합니다."}
        return await signup_payload(ctx.admin, user_id)
    if not order_id:
        return {"skipped": "주문을 골라야 합니다."}
    return await order_payload(ctx.admin, kind, order_id, allow_missing=allow_missing,
                               shipment_id=shipment_id if kind in SHIPPING_KINDS else None)


async def _authorize(ctx: FnCtx) -> FnResult | None:
    """None 이면 통과. 슈퍼는 전부, 농가 멤버는 자기 농가 주문 알림만."""
    if not ctx.user_id:
        return fail("로그인이 필요합니다.", 401)
    if await is_admin(ctx.admin, ctx.user_id):
        return None

    action = str(ctx.body.get("action") or "")
    kind = str(ctx.body.get("kind") or "")
    order_id = str(ctx.body.get("orderId") or "") or None
    user_id = str(ctx.body.get("userId") or "") or None
    log_id = str(ctx.body.get("logId") or "") or None

    if action == "templates":
        member = await ctx.admin.fetchval(
            "select 1 from public.farm_members where user_id = $1 limit 1", ctx.user_id)
        return None if member else fail("관리자만 사용할 수 있습니다.", 403)

    farm_id: str | None = None
    if log_id:
        log = await ctx.admin.fetchrow(
            f"select {LOG_COLUMNS} from public.alimtalk_logs where id = $1", log_id)
        if not log:
            return fail("발송 로그를 찾을 수 없습니다.", 404)
        if log["kind"] == "signup" or not log["farm_id"]:
            return fail("관리자만 사용할 수 있습니다.", 403)
        farm_id = str(log["farm_id"])
        kind = log["kind"]
    elif order_id:
        order = await ctx.admin.fetchrow(
            "select farm_id from public.orders where id = $1", order_id)
        if not order:
            return fail("주문을 찾을 수 없습니다.", 404)
        farm_id = str(order["farm_id"])
    else:
        return fail("관리자만 사용할 수 있습니다.", 403)

    if kind == "signup" or user_id:
        return fail("관리자만 사용할 수 있습니다.", 403)
    if not farm_id or not await is_farm_member(ctx.admin, ctx.user_id, farm_id):
        return fail("이 주문의 알림톡을 보낼 권한이 없습니다.", 403)
    return None


async def alimtalk_manual(ctx: FnCtx) -> FnResult:
    denied = await _authorize(ctx)
    if denied is not None:
        return denied

    action = str(ctx.body.get("action") or "")
    if action == "templates":
        return ok({"templates": _templates()})

    kind = str(ctx.body.get("kind") or "")
    order_id = str(ctx.body.get("orderId") or "") or None
    user_id = str(ctx.body.get("userId") or "") or None
    shipment_id = str(ctx.body.get("shipmentId") or "") or None

    if action == "prepare":
        log_id = str(ctx.body.get("logId") or "") or None
        if log_id:
            log = await ctx.admin.fetchrow(
                f"select {LOG_COLUMNS} from public.alimtalk_logs where id = $1", log_id)
            if not log:
                return fail("발송 로그를 찾을 수 없습니다.", 404)
            kind = log["kind"]
            order_id = str(log["order_id"]) if log["order_id"] else None
            user_id = str(log["user_id"]) if log["user_id"] else None
            shipment_id = str(log["shipment_id"]) if log["shipment_id"] else None
        if kind not in TEMPLATES:
            return fail("kind 는 order_done·tracking·delivered·signup 중 하나여야 합니다.")
        if log_id and not _has_target(log):
            payload = await _log_payload(ctx, log)
        else:
            payload = await _payload(ctx, kind, order_id, user_id, allow_missing=True,
                                     shipment_id=shipment_id)
            # 로그 재전송 미리보기: 그 로그 번호만 (자동 발송의 최대 2통과 구분).
            if log_id and "skipped" not in payload:
                payload = {
                    **payload,
                    "phone": log["phone"],
                    "receivers": [{"phone": log["phone"], "name": payload.get("name")}],
                }
        if "skipped" in payload:
            return fail(payload["skipped"])
        receivers = payload.get("receivers") or (
            [{"phone": payload["phone"], "name": payload["name"]}]
            if payload.get("phone") else []
        )
        names = [str(r.get("name") or "").strip() for r in receivers if str(r.get("name") or "").strip()]
        phones = [_mask(r.get("phone")) for r in receivers if _mask(r.get("phone"))]
        return ok({
            "kind": kind,
            "orderId": payload["order_id"],
            "userId": payload["user_id"],
            "orderNo": payload["order_no"],
            "farmName": payload["farm_name"],
            "recipientName": " · ".join(names) if names else payload["name"],
            "recipientPhone": " · ".join(p for p in phones if p) if phones else _mask(payload["phone"]),
            "receiverCount": len(receivers) if receivers else (1 if payload.get("phone") else 0),
            "variables": payload["variables"],
            # 주문·회원이 없는 로그 재전송: 받는 사람은 그 로그의 번호다.
            "fromLog": bool(payload.get("from_log")),
            "shipmentId": payload.get("shipment_id"),
            "shipments": await _shipments(ctx, payload.get("order_id")) if kind in SHIPPING_KINDS else [],
        })

    if action == "send":
        if kind not in TEMPLATES:
            return fail("kind 는 order_done·tracking·delivered·signup 중 하나여야 합니다.")
        values = ctx.body.get("variables")
        if not isinstance(values, dict):
            return fail("variables 가 필요합니다.")
        try:
            variables = check_variables(kind, values)
        except ValueError as error:
            return fail(str(error))
        resend_of = str(ctx.body.get("resendOf") or "") or None
        original = None
        if resend_of:
            original = await ctx.admin.fetchrow(
                f"select {LOG_COLUMNS} from public.alimtalk_logs where id = $1", resend_of)
            if not original or original["kind"] != kind:
                return fail("재전송하려는 원래 로그와 종류·대상이 다릅니다.")
            if original["shipment_id"]:
                shipment_id = str(original["shipment_id"])

        if original is not None and not _has_target(original):
            # 대상 없는 로그는 그 로그의 번호로만. 요청의 orderId·userId 는 받지 않는다.
            if order_id or user_id:
                return fail("재전송하려는 원래 로그와 종류·대상이 다릅니다.")
            payload = await _log_payload(ctx, original)
        else:
            payload = await _payload(ctx, kind, order_id, user_id, allow_missing=True,
                                     shipment_id=shipment_id)
            if original is not None and not (
                str(original["order_id"]) == payload.get("order_id") if kind in ORDER_KINDS
                else str(original["user_id"]) == payload.get("user_id")
            ):
                return fail("재전송하려는 원래 로그와 종류·대상이 다릅니다.")
        if "skipped" in payload:
            return fail(payload["skipped"])
        receivers = payload.get("receivers") or (
            [{"phone": payload["phone"], "name": payload["name"]}]
            if payload.get("phone") else []
        )
        # 특정 로그 재전송: 그 로그에 찍힌 번호 1통만. 신규 수동 발송은 receivers 전부(배송 최대 2).
        if original is not None:
            receivers = [{"phone": original["phone"], "name": payload.get("name")}]
        elif payload.get("from_log"):
            receivers = [{"phone": payload["phone"], "name": payload["name"]}]
        if not any(normalize_phone(r.get("phone")) for r in receivers):
            return fail("받는 사람 휴대폰 번호가 없습니다.")

        results: list[dict[str, Any]] = []
        for receiver in receivers:
            per_vars = dict(variables)
            if "고객명" in per_vars and receiver.get("name"):
                per_vars["고객명"] = receiver["name"]
            results.append(await send_alimtalk(
                ctx.admin, kind=kind, phone=receiver.get("phone"), name=receiver.get("name"),
                variables=per_vars, sender_key=payload["sender_key"], order_id=payload["order_id"],
                user_id=payload["user_id"], farm_id=payload["farm_id"], force=True,
                sent_by=ctx.user_id, resend_of=resend_of, shipment_id=payload.get("shipment_id")))
        if len(results) == 1:
            return ok(results[0])
        return ok({
            "sent": any(r.get("sent") for r in results),
            "results": results,
            "message": f"{sum(1 for r in results if r.get('sent'))}/{len(results)}건 발송",
        })

    return fail("action 은 templates·prepare·send 중 하나여야 합니다.")
