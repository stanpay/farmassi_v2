"""주문 추가 데모용 Bearer 토큰 + IP 호출 한도.

로그인 JWT 가 아닐 때 ORDER_CREATE_DEMO_TOKEN 과 일치하면 데모 호출로 본다.
쓰기 RPC 에는 절대 쓰지 말고, parse/match/epost/juso 네 개만 허용한다.
"""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque

from fastapi import Request

# 데모 토큰으로만 열 수 있는 RPC. create-farm-orders 등은 여기 넣지 않는다.
DEMO_ALLOWED_RPCS = frozenset(
    {
        "parse-order-messages",
        "match-farm-products",
        "epost-address",
        "juso-building",
    }
)

# Claude 호출이 비싼 쪽
_EXPENSIVE = frozenset({"parse-order-messages", "match-farm-products"})
# 주소 조회
_ADDRESS = frozenset({"epost-address", "juso-building"})

_WINDOW_SEC = 3600
# ip -> deque[timestamps]
_hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def demo_token() -> str | None:
    value = (os.environ.get("ORDER_CREATE_DEMO_TOKEN") or "").strip()
    return value or None


def is_demo_bearer(token: str | None) -> bool:
    expected = demo_token()
    if not expected or not token:
        return False
    return token == expected


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for") or ""
    if forwarded:
        return forwarded.split(",")[0].strip() or "unknown"
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _limit_for(name: str) -> int:
    if name in _EXPENSIVE:
        return int(os.environ.get("ORDER_CREATE_DEMO_LIMIT_PARSE", "10"))
    if name in _ADDRESS:
        return int(os.environ.get("ORDER_CREATE_DEMO_LIMIT_ADDRESS", "60"))
    return 0


def check_demo_rate_limit(rpc_name: str, ip: str) -> str | None:
    """한도 안이면 None, 넘으면 사용자용 메시지."""
    limit = _limit_for(rpc_name)
    if limit <= 0:
        return "이 API 는 데모로 열 수 없습니다."

    bucket = "parse" if rpc_name in _EXPENSIVE else "address"
    key = (ip, bucket)
    now = time.monotonic()
    q = _hits[key]
    while q and now - q[0] > _WINDOW_SEC:
        q.popleft()
    if len(q) >= limit:
        return "데모 호출 한도를 넘었습니다. 잠시 후 다시 시도해 주세요."
    q.append(now)
    return None
