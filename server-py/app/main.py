"""
farmassi API (FastAPI).

Node 서버(server/)를 옮기는 중이다. 두 서버가 동시에 떠 있어도 되도록
경로별로 nginx 에서 넘긴다. 응답 형태는 Node 쪽과 같아야 한다 —
프론트가 그 형태에 맞춰져 있고 거슬러 올라가면 PostgREST 형식이다.
"""
import asyncio
import hmac
import json
import os
import re
import time
import traceback
from contextlib import asynccontextmanager

import base64

import asyncpg
from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import chatbot, db
from .shared import delivery_tracker
from .shared.shipping_tracking import handle_webhook as handle_delivery_webhook
from .config import config
from .demo_order_auth import (
    DEMO_ALLOWED_RPCS,
    check_demo_rate_limit,
    client_ip,
    is_demo_bearer,
)
from .jwt_session import sign, verify
from .functions import FUNCTIONS, FnCtx
from .kakao import app_handoff_html, callback_url, is_app_callback_url, start_url
from .query import run_query
from .scheduler import start_scheduler
from .storage import delete_image, resolve_file, upload_image
from .version import VERSION


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.connect()
    print(f"farmassi API (py) v{VERSION['version']} ({VERSION['commit']}) → http://127.0.0.1:{config.port}")
    task = start_scheduler()
    yield
    if task is not None:
        task.cancel()
    await chatbot.close()
    await db.disconnect()


app = FastAPI(lifespan=lifespan, docs_url="/docs", redoc_url=None)


@app.middleware("http")
async def cors(request: Request, call_next):
    """
    Node 의 cors() 와 같게 동작시킨다.

    브라우저가 자격증명을 보내야 하므로 * 를 쓸 수 없다. 허용한 출처만
    그대로 돌려준다. FastAPI 의 CORSMiddleware 를 쓰지 않은 이유는
    허용되지 않은 출처에도 헤더를 붙이는 등 세부가 달라서다.
    """
    origin = request.headers.get("origin")
    if request.method == "OPTIONS":
        # 204 는 본문이 없어야 한다. JSONResponse(None) 은 "null" 4바이트를 실어서
        # uvicorn 이 사전 요청마다 "Response content longer than Content-Length" 를 냈다.
        response = Response(status_code=204)
    else:
        try:
            response = await call_next(request)
        except Exception as exc:  # noqa: BLE001
            # 처리 중 예외는 아래 on_error 와 같은 400 { error } 로 낸다. 여기서 받지 않으면
            # 예외가 이 미들웨어를 건너뛰어 CORS 헤더가 빠지고, 브라우저는 응답을 못 읽어
            # DB 가 준 사유(예: '이미 ○○농가에 연결된 계정') 대신 '서버에 연결하지 못했습니다'를 띄운다.
            traceback.print_exc()
            response = JSONResponse({"error": str(exc)}, status_code=400)

    if origin and (origin in config.site_origins or origin.startswith("http://localhost")):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Credentials"] = "true"
    response.headers["Access-Control-Allow-Headers"] = "authorization, content-type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
    return response


def user_id(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer "):
        return None
    claims = verify(header[7:])
    return claims["sub"] if claims else None


@app.exception_handler(StarletteHTTPException)
async def on_http_error(_: Request, exc: StarletteHTTPException):
    """맞는 경로가 없으면 Node 와 같은 본문을 낸다. 프론트가 문구로 분기하지는
    않지만, 대조로 차이를 잡아내려면 형태가 같아야 한다."""
    if exc.status_code == 404:
        return JSONResponse({"error": "없는 주소입니다."}, status_code=404)
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


@app.exception_handler(Exception)
async def on_error(_: Request, exc: Exception):
    """Node 쪽과 같이 처리 실패는 400 에 { error } 로 낸다."""
    return JSONResponse({"error": str(exc)}, status_code=400)


# 상태 점검. 업타임 감시 도구가 HEAD 로 확인하는 경우가 있어 GET·HEAD 둘 다 받는다.
@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"ok": True}


@app.get("/version")
async def version():
    """화면에서 지금 돌고 있는 서버가 무엇인지 보여주기 위한 것."""
    return VERSION


@app.get("/auth/me")
async def auth_me(uid: str | None = Depends(user_id)):
    if not uid:
        return {"user": None}
    async with db.with_user(uid) as conn:
        row = await conn.fetchrow("select * from profiles where id = $1", uid)
    return {"user": {"id": uid, "profile": dict(row)} if row else None}


@app.post("/query")
async def query(request: Request, uid: str | None = Depends(user_id)):
    """데이터 게이트웨이. RLS 가 적용되는 커넥션으로 나간다."""
    body = await request.json()
    # DB 에 컬럼을 더하는 등 스키마가 바뀌면 커넥션에 캐시된 쿼리 계획이 무효가 되어 첫 요청이
    # InvalidCachedStatementError 로 실패한다 (asyncpg). 트랜잭션째 버려졌으므로 한 번만 다시 한다.
    # /query 는 실패하면 트랜잭션이 통째로 되돌려져 다시 해도 안전하다. /rpc 는 외부 호출(알림톡 등)이
    # 있을 수 있어 다시 하지 않는다.
    for attempt in (1, 2):
        try:
            async with db.with_user(uid) as conn:
                result = await run_query(conn, body)
            break
        except asyncpg.exceptions.InvalidCachedStatementError:
            if attempt == 2:
                raise
    return {"data": result.data, "count": result.count, "error": None}


# Delivery Tracker 웹훅. 서명이 없어서 주소에 비밀 토큰을 넣고, 받은 내용은 다시 조회해 확인한다.
# 문서 권장: 1초 안에 202. 받은 시각만 남기고 처리는 뒤에서 한다.
_webhook_tasks: set[asyncio.Task] = set()


async def _process_delivery_webhook(event_id: str) -> None:
    try:
        async with db.with_admin() as conn:
            await handle_delivery_webhook(conn, event_id)
    except Exception as error:  # noqa: BLE001
        traceback.print_exc()
        async with db.with_admin() as conn:
            await conn.execute(
                "update public.delivery_webhook_events set outcome = 'error', error = $2,"
                " processed_at = now() where id = $1", event_id, str(error)[:500])


@app.post("/webhooks/delivery-tracker/{token}")
async def delivery_tracker_webhook(token: str, request: Request):
    expected = delivery_tracker.webhook_token()
    if not expected or not hmac.compare_digest(token.encode(), expected.encode()):
        return JSONResponse({"error": "not found"}, status_code=404)
    try:
        body = await request.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict):
        body = {}
    carrier_id = str(body.get("carrierId") or "")[:64]
    number = re.sub(r"[\s-]", "", str(body.get("trackingNumber") or ""))[:40]
    async with db.with_admin() as conn:
        event_id = await conn.fetchval(
            """insert into public.delivery_webhook_events (carrier_id, tracking_number)
               values ($1, $2) returning id""", carrier_id, number)
    task = asyncio.create_task(_process_delivery_webhook(str(event_id)))
    _webhook_tasks.add(task)
    task.add_done_callback(_webhook_tasks.discard)
    return Response(status_code=202)


# 카카오 챗봇용 읽기 전용 조회 (doc/chatbot/developer-handoff.md). 프로토타입 — 테스트 채널 전용.
_CHATBOT_PG_CODES = {"57014": "timeout", "25006": "read_only"}


def _chatbot_log(status: str, started: float, sql: str, rows: int | None = None) -> None:
    # 무엇을 조회했는지 남긴다. 결과 값은 남기지 않는다.
    ms = int((time.monotonic() - started) * 1000)
    rows_part = f" rows={rows}" if rows is not None else ""
    print(f"[chatbot] {status}{rows_part} {ms}ms sql={sql[:2000]!r}", flush=True)


@app.post("/chatbot/query")
async def chatbot_query(request: Request):
    if not chatbot.enabled():
        return JSONResponse({"error": {"code": "disabled"}}, status_code=503)
    if not chatbot.authorized(request.headers.get("x-chatbot-key")):
        return JSONResponse({"error": {"code": "unauthorized"}}, status_code=401)

    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return JSONResponse({"error": {"code": "bad_request", "message": "본문은 JSON 객체여야 합니다"}},
                            status_code=400)
    sql = str(body.get("sql") or "").strip()
    params = body.get("params") if body.get("params") is not None else []
    if (not sql or len(sql) > chatbot.MAX_SQL or not isinstance(params, list)
            or any(not (p is None or isinstance(p, (str, int, float, bool))) for p in params)):
        return JSONResponse({"error": {"code": "bad_request",
                                       "message": "sql 은 1~10000자, params 는 문자열·숫자·불리언·null 배열"}},
                            status_code=400)

    started = time.monotonic()
    try:
        result = await chatbot.run(sql, params)
    except asyncpg.PostgresError as error:
        code = _CHATBOT_PG_CODES.get(error.sqlstate, "sql_error")
        _chatbot_log(f"{code} {error.sqlstate}", started, sql)
        return JSONResponse({"error": {"code": code, "pg_code": error.sqlstate, "message": str(error)}},
                            status_code=400)
    except (asyncpg.InterfaceError, asyncpg.exceptions.DataError, TypeError, ValueError) as error:
        # params 개수·타입이 SQL 과 안 맞을 때
        _chatbot_log("bad_request", started, sql)
        return JSONResponse({"error": {"code": "bad_request", "message": str(error)}}, status_code=400)
    _chatbot_log("ok", started, sql, result["row_count"])
    return result


# 챗봇이 농가 회원 대신 부르는 RPC. 카카오 appUserId 로 회원을 찾고, 그 회원 권한으로 /rpc 와 똑같이 실행한다.
# 연결된 회원이 없으면 아예 부르지 않는다. 키를 가진 쪽(챗봇)이 카카오가 준 appUserId 를 그대로 넘긴다는 전제다.
CHATBOT_RPC = ("review-farm-orders", "create-farm-orders")


@app.post("/chatbot/rpc/{name}")
async def chatbot_rpc(name: str, request: Request):
    if not chatbot.key_configured():
        return JSONResponse({"error": "챗봇 API 가 꺼져 있습니다.", "code": "disabled"}, status_code=503)
    if not chatbot.authorized(request.headers.get("x-chatbot-key")):
        return JSONResponse({"error": "키가 맞지 않습니다.", "code": "unauthorized"}, status_code=401)
    if name not in CHATBOT_RPC:
        return JSONResponse({"error": f"챗봇이 부를 수 없는 함수: {name}", "code": "not_found"}, status_code=404)
    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return JSONResponse({"error": "본문은 JSON 객체여야 합니다.", "code": "bad_request"}, status_code=400)
    kakao_id = str(body.pop("kakaoUserId", "") or "").strip()
    body.pop("__byCron", None)
    if not kakao_id:
        return JSONResponse({"error": "kakaoUserId(카카오 appUserId)가 필요합니다.", "code": "bad_request"},
                            status_code=400)

    started = time.monotonic()
    async with db.with_admin() as conn:
        uid = await conn.fetchval(
            """select user_id::text from auth.identities
                where provider = 'kakao' and provider_user_id = $1 limit 1""", kakao_id)
        if not uid:
            print(f"[chatbot-rpc] {name} not_linked", flush=True)
            return JSONResponse({"error": "이 카카오 계정과 연결된 farmassi 회원이 없습니다. 먼저 카카오로 로그인해 주세요.",
                                 "code": "not_linked"}, status_code=403)
        if not str(body.get("farmId") or "").strip():
            farms = [dict(r) for r in await conn.fetch(
                """select f.id::text as id, f.name from public.farm_members m
                     join public.farms f on f.id = m.farm_id where m.user_id = $1 order by f.name""", uid)]
            if len(farms) != 1:
                return JSONResponse({"error": "어느 농가 주문인지 farmId 를 보내 주세요." if farms
                                     else "이 회원은 연결된 농가가 없습니다.",
                                     "code": "farm_required" if farms else "no_farm", "farms": farms},
                                    status_code=400 if farms else 403)
            body["farmId"] = farms[0]["id"]
        result = await FUNCTIONS[name](FnCtx(user_id=uid, body=body, admin=conn))
    print(f"[chatbot-rpc] {name} {result.status} {int((time.monotonic() - started) * 1000)}ms", flush=True)
    return JSONResponse(result.body, status_code=result.status)


@app.post("/rpc/{name}")
async def rpc(name: str, request: Request, uid: str | None = Depends(user_id)):
    """Edge Function 대체. 이름은 그대로 유지한다."""
    handler = FUNCTIONS.get(name)
    if handler is None:
        return JSONResponse({"error": f"없는 함수: {name}"}, status_code=404)

    raw = await request.body()
    body = json.loads(raw) if raw else {}
    # 크론은 시크릿 헤더로 들어온다. 로그인 없이 실행할 수 있는 유일한 경로(데모 토큰 제외).
    cron_secret = os.environ.get("CRON_SECRET")
    if cron_secret and request.headers.get("x-cron-secret") == cron_secret:
        body["__byCron"] = True

    demo_caller = False
    if uid is None:
        header = request.headers.get("authorization", "")
        bearer = header[7:] if header.startswith("Bearer ") else ""
        if is_demo_bearer(bearer):
            if name not in DEMO_ALLOWED_RPCS:
                return JSONResponse(
                    {"error": "데모로 사용할 수 없는 API입니다."},
                    status_code=403,
                )
            limited = check_demo_rate_limit(name, client_ip(request))
            if limited:
                return JSONResponse({"error": limited}, status_code=429)
            demo_caller = True

    async with db.with_admin() as conn:
        result = await handler(
            FnCtx(user_id=uid, body=body, admin=conn, demo_caller=demo_caller)
        )
    return JSONResponse(result.body, status_code=result.status)


# 업로드는 base64 로 33% 부풀기 때문에 일반 요청보다 크게 받는다.
MAX_BODY = 2 * 1024 * 1024
MAX_UPLOAD_BODY = 9 * 1024 * 1024   # 5MB 원본 + base64 여유


@app.get("/files/{path:path}")
async def files(path: str):
    """업로드된 파일을 공개로 내보낸다. nginx 를 거치지 않는 경로에서도 동작하도록."""
    try:
        found = resolve_file(path)
    except Exception:  # noqa: BLE001
        return JSONResponse(None, status_code=400)
    if found is None:
        return JSONResponse({"error": "파일을 찾을 수 없습니다."}, status_code=404)
    full, mime = found
    return FileResponse(full, media_type=mime,
                        headers={"Cache-Control": "public, max-age=31536000, immutable"})


@app.post("/storage/upload")
async def storage_upload(request: Request, uid: str | None = Depends(user_id)):
    raw = await request.body()
    if len(raw) > MAX_UPLOAD_BODY:
        raise Exception(f"요청 본문이 너무 큽니다. (최대 {MAX_UPLOAD_BODY // 1024 // 1024}MB)")
    body = json.loads(raw) if raw else {}
    data = base64.b64decode(str(body.get("data") or ""), validate=False)
    async with db.with_user(uid) as conn:
        return await upload_image(conn, uid, str(body.get("path") or ""),
                                  str(body.get("contentType") or ""), data)


@app.post("/storage/delete")
async def storage_delete(request: Request, uid: str | None = Depends(user_id)):
    body = await request.json() if await request.body() else {}
    async with db.with_user(uid) as conn:
        await delete_image(conn, uid, str(body.get("path") or ""))
    return {"ok": True}


@app.get("/auth/kakao/start")
async def kakao_start(redirect: str | None = None):
    return RedirectResponse(start_url(redirect), status_code=302)


@app.get("/auth/kakao/callback")
async def kakao_callback(code: str | None = None, state: str | None = None):
    target = await callback_url(code, state)
    if is_app_callback_url(target):
        return HTMLResponse(app_handoff_html(target), headers={"Cache-Control": "no-store"})
    return RedirectResponse(target, status_code=302)


@app.post("/auth/dev-login")
async def dev_login(request: Request):
    """카카오 로그인이 붙기 전까지 쓰는 임시 발급구. ALLOW_DEV_LOGIN 이 켜져 있을 때만."""
    if os.environ.get("ALLOW_DEV_LOGIN") != "true":
        return JSONResponse({"error": "사용할 수 없습니다."}, status_code=404)
    body = await request.json() if await request.body() else {}
    email = str(body.get("email") or "").strip()
    if not email:
        return JSONResponse({"error": "email 이 필요합니다."}, status_code=400)

    async with db.with_admin() as conn:
        found = await conn.fetchval("select id from auth.users where email = $1", email)
        if found:
            uid = found
        else:
            uid = await conn.fetchval(
                "insert into auth.users (email, raw_user_meta_data)"
                " values ($1, $2) returning id",
                email, json.dumps({"nickname": body.get("name") or email.split("@")[0]}))
    return {"token": sign(uid), "userId": uid}
