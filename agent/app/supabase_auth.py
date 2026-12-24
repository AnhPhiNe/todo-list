"""Xác thực Supabase JWT và đọc, giữ chỗ, đối soát lượt Trợ lý qua các hàm SQL phía máy chủ.

Không bao giờ ghi IP thô, device ID thô hay access token vào log.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass

import httpx

from .config import Settings
from .telemetry import UsageBreakdown

log = logging.getLogger("nhip.auth")

_clients: dict[asyncio.AbstractEventLoop, httpx.AsyncClient] = {}
# Máy chủ AI và Supabase cách nhau nửa vòng trái đất: mở kết nối mới tốn thêm vài vòng đi về. Mặc định httpx chỉ giữ 5 giây,
# nên lượt nào cũng phải mở lại; giữ 4 phút (Supabase giữ lâu hơn thế).
_LIMITS = httpx.Limits(max_connections=100, max_keepalive_connections=20, keepalive_expiry=240.0)


@asynccontextmanager
async def connection_pool():
    loop = asyncio.get_running_loop()
    async with httpx.AsyncClient(timeout=8.0, limits=_LIMITS) as client:
        _clients[loop] = client
        try:
            yield
        finally:
            _clients.pop(loop, None)


@asynccontextmanager
async def _client():
    shared = _clients.get(asyncio.get_running_loop())
    if shared is not None:
        yield shared
    else:
        async with httpx.AsyncClient(timeout=8.0) as client:
            yield client


# App đọc số lượt lúc mở Trợ lý nên token đã được xác thực trước khi người dùng gõ xong câu. Xóa tài khoản thì bỏ cache ngay.
_TOKEN_TTL_S = 300.0
_TOKEN_CACHE_MAX = 500
_token_cache: dict[str, tuple[VerifiedUser, float]] = {}


@dataclass(frozen=True)
class VerifiedUser:
    user_id: str


@dataclass(frozen=True)
class QuotaInfo:
    """Lượt Trợ lý của một tài khoản. `daily_limit` lượt miễn phí mỗi ngày (`daily_used` đã dùng hôm nay), dùng trước.
    Hết lượt ngày thì tới kho cũ: `credits` lượt thử trọn đời cũ, `paid_credits` lượt mua bằng mã, `used` đếm lượt đã trừ
    vào kho cũ. Còn lại = lượt ngày còn + kho cũ còn (không âm). DB cũ chưa có lượt ngày thì daily_limit = 0.
    """

    plan: str
    credits: int
    used: int
    remaining: int
    trial_exempt: bool = False
    paid_credits: int = 0
    daily_limit: int = 0
    daily_used: int = 0

    def to_dict(self) -> dict[str, str | int | bool]:
        out: dict[str, str | int | bool] = {
            "plan": self.plan,
            "credits": self.credits,
            "paid_credits": self.paid_credits,
            "used": self.used,
            "remaining": self.remaining,
            "trial_exempt": self.trial_exempt,
        }
        if self.daily_limit:
            out |= {"daily_limit": self.daily_limit, "daily_used": self.daily_used}
        return out


@dataclass(frozen=True)
class ConsumeResult:
    ok: bool
    reason: str | None
    quota: QuotaInfo | None = None


@dataclass(frozen=True)
class TurnTicket:
    user_id: str
    request_id: str
    lease_id: str


class AuthUnavailable(RuntimeError):
    pass


def clear_token_cache() -> None:
    _token_cache.clear()


def forget_user_tokens(user_id: str) -> None:
    """Bỏ mọi token đã cache của một tài khoản, dùng sau khi xóa tài khoản."""
    for key, (user, _) in list(_token_cache.items()):
        if user.user_id == user_id:
            _token_cache.pop(key, None)


def effective_salt(settings: Settings) -> str:
    if settings.ip_hash_salt is not None:
        return settings.ip_hash_salt.get_secret_value()
    if settings.supabase_service_role_key is not None:
        key = settings.supabase_service_role_key.get_secret_value()
        return hashlib.sha256(key.encode()).hexdigest()[:32]
    return "nhip-local-salt"


def hash_identifier(value: str, salt: str) -> str:
    """Băm SHA-256 kèm salt cho IP hoặc device_id; chuỗi rỗng trả chuỗi rỗng."""
    clean = value.strip()
    if not clean:
        return ""
    return hashlib.sha256(f"{salt}:{clean}".encode()).hexdigest()


def _base_url(settings: Settings) -> str:
    return (settings.supabase_url or "").rstrip("/")


def _service_headers(settings: Settings) -> dict[str, str]:
    key = settings.supabase_service_role_key.get_secret_value() if settings.supabase_service_role_key else ""
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # khóa sb_secret_ chỉ gửi ở header apikey, cổng Supabase tự đổi sang quyền tương ứng
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def token_is_known(token: str) -> bool:
    """Token đã được Supabase xác thực và còn trong cache, nên kiểm lại không tốn lần hỏi nào."""
    cached = _token_cache.get(hashlib.sha256(token.encode()).hexdigest())
    return cached is not None and cached[1] > time.monotonic()


async def verify_user_token(token: str, settings: Settings) -> VerifiedUser | None:
    """Xác thực access token của người dùng với Supabase Auth (/auth/v1/user), có cache ngắn 5 phút."""
    if not token or len(token) > 8192:
        return None
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise AuthUnavailable()

    now = time.monotonic()
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    cached = _token_cache.get(token_hash)
    if cached and cached[1] > now:
        return cached[0]

    url = f"{_base_url(settings)}/auth/v1/user"
    headers = {
        "apikey": settings.supabase_service_role_key.get_secret_value(),
        "Authorization": f"Bearer {token}",
    }
    try:
        async with _client() as client:
            try:
                resp = await client.get(url, headers=headers)
            except httpx.RemoteProtocolError:  # kết nối giữ sẵn vừa bị đầu kia đóng: hỏi lại một lần
                resp = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        log.warning("supabase_auth_network_err err=%s", type(exc).__name__)
        raise AuthUnavailable() from exc

    if resp.status_code in (401, 403):
        _token_cache.pop(token_hash, None)
        return None
    if resp.status_code != 200:
        raise AuthUnavailable()
    try:
        data = resp.json()
    except ValueError as exc:
        raise AuthUnavailable() from exc
    if not isinstance(data, dict):
        raise AuthUnavailable()
    uid = data.get("id")
    if not isinstance(uid, str) or not uid:
        return None
    app_metadata = data.get("app_metadata")
    if not isinstance(app_metadata, dict):
        app_metadata = {}
    providers = app_metadata.get("providers")
    is_google = app_metadata.get("provider") == "google" or (isinstance(providers, list) and "google" in providers)
    if settings.beta and (not is_google or not data.get("email_confirmed_at")):
        return None

    user = VerifiedUser(user_id=uid)
    if len(_token_cache) >= _TOKEN_CACHE_MAX:
        # Dọn các mục hết hạn trước; nếu vẫn đầy thì bỏ bớt mục cũ nhất
        expired = [k for k, (_, exp) in _token_cache.items() if exp <= now]
        for k in expired:
            _token_cache.pop(k, None)
        if len(_token_cache) >= _TOKEN_CACHE_MAX:
            _token_cache.clear()
    # Chỉ dùng exp để rút ngắn cache sau khi chính Auth đã xác thực token.
    try:
        payload = token.split(".")[1]
        exp = int(json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["exp"])
        ttl = min(_TOKEN_TTL_S, exp - time.time())
        if ttl > 0:
            _token_cache[token_hash] = (user, time.monotonic() + ttl)
    except (IndexError, KeyError, ValueError, TypeError):
        pass
    return user


def _read_quota(data: object) -> QuotaInfo | None:
    if not isinstance(data, dict):
        return None
    plan = data.get("plan")
    credits, used = data.get("credits"), data.get("used")
    # Hàm SQL trước migration gói lượt không trả khóa này: coi như chưa mua lượt nào.
    paid = data.get("paid_credits", 0)
    if plan not in ("free", "pro") or any(type(n) is not int or n < 0 for n in (credits, used, paid)):
        return None
    exempt = data.get("trial_exempt") is True
    # Lượt ngày (từ migration 20261221090000): thiếu hay sai kiểu thì coi như DB cũ, không có lượt ngày.
    limit, daily = data.get("daily_limit", 0), data.get("daily_used", 0)
    if type(limit) is not int or type(daily) is not int or limit < 0 or daily < 0:
        limit = daily = 0
    daily = min(daily, limit)
    return QuotaInfo(
        plan=plan,
        credits=credits,
        used=used,
        remaining=999 if exempt or plan == "pro" else (limit - daily) + max(0, credits + paid - used),
        trial_exempt=exempt,
        paid_credits=paid,
        daily_limit=limit,
        daily_used=daily,
    )


def _new_account_quota(settings: Settings) -> QuotaInfo:
    """Tài khoản chưa có hồ sơ: đủ lượt ngày, kho cũ theo mặc định."""
    return QuotaInfo(
        "free",
        settings.free_ai_credits,
        0,
        settings.free_daily_turns + settings.free_ai_credits,
        daily_limit=settings.free_daily_turns,
    )


async def get_user_quota(user_id: str, settings: Settings) -> QuotaInfo:
    """Đọc số lượt AI hiện tại của tài khoản bằng hàm SQL get_beta_ai_quota."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise AuthUnavailable()
    try:
        async with _client() as client:
            resp = await client.post(
                f"{_base_url(settings)}/rest/v1/rpc/get_beta_ai_quota",
                headers=_service_headers(settings),
                json={"p_user_id": user_id},
            )
        resp.raise_for_status()
        data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("supabase_quota_rpc_err err=%s", type(exc).__name__)
        raise AuthUnavailable() from exc
    if data is None:  # chưa có hồ sơ
        return _new_account_quota(settings)
    quota = _read_quota(data)
    if not quota:
        raise AuthUnavailable()
    return quota


async def _budget_rpc(name: str, payload: dict, settings: Settings) -> object:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        return None
    url = f"{_base_url(settings)}/rest/v1/rpc/{name}"
    async with _client() as client:
        for _ in range(2):
            try:
                resp = await client.post(url, headers=_service_headers(settings), json=payload, timeout=4.0)
                if resp.is_success:
                    return resp.json()
                if resp.status_code < 500:
                    log.warning("beta_rpc_failed name=%s status=%s", name, resp.status_code)
                    return None
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("beta_rpc_retry name=%s err=%s", name, type(exc).__name__)
    log.error("beta_rpc_unavailable name=%s", name)
    return None


def _ticket_payload(ticket: TurnTicket) -> dict[str, str]:
    return {"p_user_id": ticket.user_id, "p_request_id": ticket.request_id, "p_lease_id": ticket.lease_id}


async def reserve_turn(ticket: TurnTicket, device_hash: str, ip_hash: str, reserved_micros: int, settings: Settings) -> ConsumeResult:
    """Giữ chỗ một lượt (trừ một lượt)."""
    payload: dict[str, object] = {
        **_ticket_payload(ticket),
        "p_device_hash": device_hash,
        "p_ip_hash": ip_hash,
        "p_reserved_micros": reserved_micros,
        "p_max_accounts_per_device": settings.max_accounts_per_device,
        "p_ip_daily_limit": settings.ip_daily_ai_limit,
    }
    data = await _budget_rpc("reserve_beta_ai_turn", payload, settings)
    if not isinstance(data, dict):
        return ConsumeResult(False, "unavailable")
    quota = _read_quota(data.get("quota"))
    if data.get("ok") is True:
        return ConsumeResult(True, None, quota) if quota else ConsumeResult(False, "unavailable")
    reason = data.get("reason")
    return ConsumeResult(False, reason if isinstance(reason, str) else "unavailable", quota)


async def extend_turn(ticket: TurnTicket, extra_micros: int, settings: Settings) -> bool:
    """Xin thêm dự trù cho một bước model. Không xác nhận được (từ chối, lỗi mạng) thì coi như bị từ chối."""
    # tạo mã bước một lần, ngoài vòng thử lại, để gọi lại không giữ chỗ hai lần
    payload = {**_ticket_payload(ticket), "p_extra_micros": extra_micros, "p_step_id": str(uuid.uuid4())}
    data = await _budget_rpc("extend_beta_ai_turn_once", payload, settings)
    if isinstance(data, dict) and data.get("ok") is True:
        return True
    reason = data.get("reason") if isinstance(data, dict) else "unavailable"
    log.info("beta_extend_rejected reason=%s", reason if isinstance(reason, str) else "unavailable")
    return False


async def settle_turn(
    ticket: TurnTicket,
    usage_micros: int | None,
    refund: bool,
    settings: Settings,
    *,
    model_calls: int | None = None,
    usage: UsageBreakdown | None = None,
) -> QuotaInfo | None:
    payload: dict[str, object] = {**_ticket_payload(ticket), "p_used_micros": usage_micros, "p_refund": refund}
    if model_calls is not None:
        payload["p_model_calls"] = model_calls
    if usage is not None:
        payload["p_input_tokens"] = usage.input_tokens
        payload["p_cached_tokens"] = min(usage.cached_tokens, usage.input_tokens)
        payload["p_output_tokens"] = usage.output_tokens
    return _read_quota(await _budget_rpc("settle_beta_ai_turn", payload, settings))


FEEDBACK_BUCKET = "feedback-shots"
_SHOTS_PER_PAGE = 100
_MAX_SHOT_PAGES = 50


async def _delete_feedback_shots(uid: str, settings: Settings) -> bool:
    """Xóa mọi ảnh góp ý của người này. Supabase không cho xóa tài khoản còn là chủ của file trong Storage."""
    base = f"{_base_url(settings)}/storage/v1/object"
    headers = _service_headers(settings)
    try:
        async with _client() as client:
            for _ in range(_MAX_SHOT_PAGES):
                listed = await client.post(
                    f"{base}/list/{FEEDBACK_BUCKET}", headers=headers, json={"prefix": f"{uid}/", "limit": _SHOTS_PER_PAGE, "offset": 0}
                )
                if not listed.is_success:
                    log.warning("feedback_shots_list_failed status=%s", listed.status_code)
                    return False
                paths = [f"{uid}/{item['name']}" for item in listed.json()]
                if not paths:
                    return True
                removed = await client.request("DELETE", f"{base}/{FEEDBACK_BUCKET}", headers=headers, json={"prefixes": paths})
                if not removed.is_success:
                    log.warning("feedback_shots_delete_failed status=%s", removed.status_code)
                    return False
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        log.warning("feedback_shots_err err=%s", type(exc).__name__)
        return False
    log.warning("feedback_shots_not_empty")
    return False


async def delete_account(user_id: str, settings: Settings) -> bool:
    """Xóa ảnh góp ý, gỡ liên hệ trong góp ý, ẩn danh sổ lượt AI rồi xóa auth user bằng Admin API (kéo theo user_states, profiles)."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise AuthUnavailable()
    try:
        uid = str(uuid.UUID(user_id))
    except ValueError:
        return False
    # làm trước bước gỡ sổ: xóa ảnh lỗi thì dừng, sổ lượt và giới hạn vẫn nguyên
    if not await _delete_feedback_shots(uid, settings):
        return False
    if await _budget_rpc("prepare_account_deletion", {"p_user_id": uid}, settings) is not True:
        return False
    url = f"{_base_url(settings)}/auth/v1/admin/users/{uid}"
    try:
        async with _client() as client:
            resp = await client.delete(url, headers=_service_headers(settings))
    except httpx.HTTPError as exc:
        log.warning("supabase_delete_user_err err=%s", type(exc).__name__)
        return False
    # 404: tài khoản đã bị xóa từ trước, coi như xong.
    if not resp.is_success and resp.status_code != 404:
        log.warning("supabase_delete_user_failed status=%s", resp.status_code)
        return False
    forget_user_tokens(uid)
    return True
