"""주문 추가 데모용 Bearer 토큰 + IP 호출 횟수 한도.

로그인 JWT 가 아닐 때 ORDER_CREATE_DEMO_TOKEN 과 일치하면 데모 호출로 본다.
쓰기 RPC 에는 절대 쓰지 말고, parse/match/epost/juso 네 개만 허용한다.
한도는 시간창이 아니라 IP당 누적 횟수다(프로세스 재시작 시 초기화).
"""
from __future__ import annotations

import os
from collections import defaultdict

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

# (ip, bucket) -> 누적 호출 수
_counts: dict[tuple[str, str], int] = defaultdict(int)

_QUOTA_EXCEEDED = "데모 호출 횟수를 모두 사용했습니다."


def demo_token() -> str | None:
    value = (os.environ.get("ORDER_CREATE_DEMO_TOKEN") or "").strip()
    return value or None


def is_demo_bearer(token: str | None) -> bool:
    expected = demo_token()
    if not expected or not token:
        return False
    return token == expected


def client_ip(request: Request) -> str:
    # X-Real-IP 는 nginx 가 $remote_addr 로 덮어쓴다 → 호출자가 꾸밀 수 없다.
    # X-Forwarded-For 는 nginx 가 뒤에 이어 붙이기만 해서($proxy_add_x_forwarded_for)
    # 첫 값을 호출자가 마음대로 넣을 수 있으므로 쓰지 않는다 (한도 우회).
    # uvicorn 은 127.0.0.1 에만 떠 있어 nginx 를 거치지 않고는 닿지 않는다.
    real_ip = (request.headers.get("x-real-ip") or "").strip()
    if real_ip:
        return real_ip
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
    """한도 안이면 None(횟수 +1), 넘으면 사용자용 메시지."""
    limit = _limit_for(rpc_name)
    if limit <= 0:
        return "이 API 는 데모로 열 수 없습니다."

    bucket = "parse" if rpc_name in _EXPENSIVE else "address"
    key = (ip, bucket)
    used = _counts[key]
    if used >= limit:
        return _QUOTA_EXCEEDED
    _counts[key] = used + 1
    return None
