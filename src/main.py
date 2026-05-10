import json
import os
import secrets
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import requests
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.sessions import SessionMiddleware

APP_MODE = os.environ.get("APP_MODE")

docs_url = None if APP_MODE == "production" else "/docs"
redoc_url = None if APP_MODE == "production" else "/redoc"
openapi_url = None if APP_MODE == "production" else "/openapi.json"

app = FastAPI(docs_url=docs_url, redoc_url=redoc_url, openapi_url=openapi_url)

NOT_FOUND_FALLBACK_URL = os.environ.get("NOT_FOUND_FALLBACK_URL", "/404.html")

SESSION_SECRET_KEY = os.environ.get("SESSION_SECRET_KEY")
if not SESSION_SECRET_KEY:
    if APP_MODE == "production":
        raise ValueError("SESSION_SECRET_KEY environment variable must be set in production mode")
    SESSION_SECRET_KEY = secrets.token_urlsafe(32)

app.add_middleware(SessionMiddleware, secret_key=SESSION_SECRET_KEY)

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"

DATA_DIR.mkdir(parents=True, exist_ok=True)

APPEALS_FILE = DATA_DIR / "appeals.json"
PROFILES_FILE = DATA_DIR / "profiles.json"
BANS_FILE = DATA_DIR / "banned_users.json"


def _read_json(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text("utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _write_json(path: Path, data: list[dict]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")


def _load_appeals() -> list[dict]:
    return _read_json(APPEALS_FILE)


def _save_appeals(data: list[dict]) -> None:
    _write_json(APPEALS_FILE, data)


def _load_profiles() -> dict[str, dict]:
    data = _read_json(PROFILES_FILE)
    if isinstance(data, dict):
        return data
    out = {}
    for item in data:
        if isinstance(item, dict) and "id" in item:
            out[item["id"]] = item
    return out


def _save_profiles(data: dict[str, dict]) -> None:
    _write_json(PROFILES_FILE, list(data.values()))


def _get_profile(user_id: str) -> dict:
    profiles = _load_profiles()
    return profiles.get(user_id, {})


def _set_profile(user_id: str, data: dict) -> None:
    profiles = _load_profiles()
    profiles[user_id] = data
    _save_profiles(profiles)


def _load_banned_users() -> list[dict]:
    return _read_json(BANS_FILE)


def _save_banned_users(data: list[dict]) -> None:
    _write_json(BANS_FILE, data)


_admin_logs: list[dict] = []
_admin_role_ids_cache: list[str] = []


def _get_admin_role_ids() -> list[str]:
    global _admin_role_ids_cache
    if _admin_role_ids_cache:
        return _admin_role_ids_cache
    role_map = parse_role_tag_map(os.environ.get("DISCORD_ROLE_TAG_MAP"))
    _admin_role_ids_cache = list(role_map.keys())
    return _admin_role_ids_cache


def _is_user_admin(*, user_id: str) -> bool:
    try:
        bot_token = env_required("DISCORD_BOT_TOKEN")
        guild_id = env_required("DISCORD_GUILD_ID")
        admin_roles = _get_admin_role_ids()

        if not admin_roles:
            return False

        member_url = f"https://discord.com/api/guilds/{guild_id}/members/{user_id}"
        member = discord_get(member_url, token=f"Bot {bot_token}")

        roles = member.get("roles") or []
        for role_id in roles:
            if str(role_id) in admin_roles:
                return True
        return False
    except Exception:
        return False


def _require_admin(request: Request) -> str:
    token = require_discord_access_token(request)
    me = discord_get("https://discord.com/api/users/@me", token=f"Bearer {token}")
    user_id = me.get("id")
    if not user_id:
        raise HTTPException(status_code=403, detail="User ID not found")
    if not _is_user_admin(user_id=user_id):
        raise HTTPException(status_code=403, detail="Admin access required")
    return user_id


def _add_admin_log(action: str, details: str, user_id: str = "system") -> None:
    _admin_logs.append(
        {
            "id": str(uuid.uuid4())[:8],
            "action": action,
            "details": details,
            "userId": user_id,
            "timestamp": datetime.now(UTC).isoformat(),
        }
    )
    if len(_admin_logs) > 500:
        _admin_logs[:100] = []


def _send_discord_webhook(message: str) -> None:
    webhook_url = os.environ.get("DISCORD_WEBHOOK_URL")
    if not webhook_url:
        return
    try:
        requests.post(webhook_url, json={"content": message}, timeout=10)
    except requests.RequestException:
        pass


def env_required(name: str) -> str:
    val = os.environ.get(name)
    if not val:
        raise HTTPException(status_code=500, detail=f"Missing env var: {name}")
    return val


def env_optional(name: str, default: str | None = None) -> str | None:
    val = os.environ.get(name)
    return default if val is None else val


def parse_role_tag_map(raw: str | None) -> dict[str, str]:
    if not raw:
        return {}
    out: dict[str, str] = {}
    parts = [p.strip() for p in raw.split(";") if p.strip()]
    for p in parts:
        if "=" not in p:
            continue
        role_id, tag = p.split("=", 1)
        role_id = role_id.strip()
        tag = tag.strip()
        if role_id and tag:
            out[role_id] = tag
    return out


def discord_get(url: str, *, token: str, timeout_s: int = 20) -> dict[str, Any]:
    resp = requests.get(url, headers={"Authorization": token}, timeout=timeout_s)
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Discord GET failed {resp.status_code}: {resp.text[:500]}")
    return resp.json()


@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}


@app.exception_handler(404)
async def exception_404_handler(request: Request, exc: HTTPException):
    return HTMLResponse(status_code=302, headers={"Location": NOT_FOUND_FALLBACK_URL})


@app.get("/auth/discord")
async def auth_discord_with_session(request: Request):
    missing: list[str] = []
    if not os.environ.get("DISCORD_CLIENT_ID"):
        missing.append("DISCORD_CLIENT_ID")
    if not os.environ.get("DISCORD_REDIRECT_URI"):
        missing.append("DISCORD_REDIRECT_URI")
    if missing:
        details = "<br/>".join(missing)
        return HTMLResponse(
            status_code=500,
            content=f"""
<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Discord env не настроен</title></head>
<body style="font-family:Inter,sans-serif;background:#0d0d14;color:#ededf2;padding:24px;">
  <h2 style="margin-top:0;">Discord OAuth не настроен</h2>
  <p>Добавь env-переменные и перезапусти сервер:</p>
  <div style="font-weight:800;">{details}</div>
  <p style="opacity:.85;margin-top:18px;">Чтобы продолжить локально, задай DISCORD_CLIENT_ID и DISCORD_REDIRECT_URI.</p>

</body>
</html>
""",
        )

    client_id = os.environ["DISCORD_CLIENT_ID"]
    redirect_uri = os.environ["DISCORD_REDIRECT_URI"]

    scopes = env_optional("DISCORD_OAUTH_SCOPES", "identify guilds")
    scope_str = scopes.replace(",", " ")

    state = secrets.token_urlsafe(16)
    request.session["oauth_discord_state"] = state

    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": scope_str,
        "state": state,
    }

    oauth_authorize = "https://discord.com/api/oauth2/authorize"
    return RedirectResponse(url=f"{oauth_authorize}?{urlencode(params)}")


@app.get("/auth/discord/callback")
async def auth_discord_callback_with_session(request: Request):
    code = request.query_params.get("code")
    state = request.query_params.get("state")
    if not code:
        raise HTTPException(status_code=400, detail="Missing query param: code")

    expected_state = request.session.get("oauth_discord_state")
    if expected_state and state != expected_state:
        raise HTTPException(status_code=400, detail="Invalid OAuth state")

    client_secret = env_required("DISCORD_CLIENT_SECRET")
    client_id = env_required("DISCORD_CLIENT_ID")
    redirect_uri = env_required("DISCORD_REDIRECT_URI")

    token_url = "https://discord.com/api/oauth2/token"
    data = {
        "client_id": client_id,
        "client_secret": client_secret,
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
    }

    resp = requests.post(token_url, data=data, timeout=20)
    if resp.status_code >= 400:
        msg = resp.text[:500]
        raise HTTPException(status_code=502, detail=f"Discord token exchange failed {resp.status_code}: {msg}")

    token_json = resp.json()
    access_token = token_json.get("access_token")
    if not access_token:
        raise HTTPException(status_code=502, detail="Discord token response missing access_token")

    request.session["discord_access_token"] = access_token
    request.session.pop("oauth_discord_state", None)

    return RedirectResponse(url="/")


@app.get("/auth/logout")
async def auth_logout(request: Request):
    request.session.pop("discord_access_token", None)
    request.session.pop("oauth_discord_state", None)
    return RedirectResponse(url="/")


def require_discord_access_token(request: Request) -> str:
    token = request.session.get("discord_access_token")
    if not token:
        raise HTTPException(status_code=401, detail="Not authorized via Discord")
    return token


@app.get("/api/me")
async def api_me(request: Request):
    token = require_discord_access_token(request)
    me = discord_get("https://discord.com/api/users/@me", token=f"Bearer {token}")
    return {
        "id": me.get("id"),
        "username": me.get("username"),
        "global_name": me.get("global_name"),
        "avatar": me.get("avatar"),
    }


@app.get("/api/me/admin")
async def api_me_admin(request: Request):
    try:
        token = require_discord_access_token(request)
        me = discord_get("https://discord.com/api/users/@me", token=f"Bearer {token}")
        user_id = me.get("id")
        is_admin = _is_user_admin(user_id=user_id) if user_id else False
        return {
            "id": me.get("id"),
            "username": me.get("username"),
            "global_name": me.get("global_name"),
            "avatar": me.get("avatar"),
            "isAdmin": is_admin,
        }
    except HTTPException:
        return {"isAdmin": False, "error": "Not authorized"}


def discord_member_roles_tagged(*, user_id: str) -> dict[str, Any]:
    bot_token = env_required("DISCORD_BOT_TOKEN")
    guild_id = env_required("DISCORD_GUILD_ID")
    role_map = parse_role_tag_map(os.environ.get("DISCORD_ROLE_TAG_MAP"))

    member_url = f"https://discord.com/api/guilds/{guild_id}/members/{user_id}"
    member = discord_get(member_url, token=f"Bot {bot_token}")

    roles = member.get("roles") or []
    tags = [role_map.get(str(r)) for r in roles if str(r) in role_map]
    tag = tags[0] if tags else "—"

    return {"user_id": user_id, "roles": roles, "tag": tag}


@app.get("/api/users")
async def api_users(request: Request):
    bot_token = env_required("DISCORD_BOT_TOKEN")
    guild_id = env_required("DISCORD_GUILD_ID")
    role_map = parse_role_tag_map(os.environ.get("DISCORD_ROLE_TAG_MAP"))

    page_limit = int(env_optional("DISCORD_MEMBERS_LIMIT", "100"))
    members_url = f"https://discord.com/api/guilds/{guild_id}/members"
    params = {"limit": min(page_limit, 1000)}

    resp = requests.get(members_url, headers={"Authorization": f"Bot {bot_token}"}, params=params, timeout=25)
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502, detail=f"Discord list members failed {resp.status_code}: {resp.text[:300]}"
        )

    members = resp.json()

    banned_ids = {b["discordId"] for b in _load_banned_users() if b.get("discordId")}

    out = []
    for m in members:
        user = m.get("user") or {}
        user_id = user.get("id")
        if not user_id:
            continue

        roles = m.get("roles") or []
        mapped = [role_map.get(str(r)) for r in roles if str(r) in role_map]
        rank = mapped[0] if mapped else "—"

        out.append(
            {
                "rank": rank,
                "name": user.get("global_name") or user.get("username") or "User",
                "id": user_id,
                "discordUserUrl": f"https://discord.com/users/{user_id}",
                "avatarUrl": user.get("avatar")
                and f"https://cdn.discordapp.com/avatars/{user_id}/{user.get('avatar')}?size=128",
                "isBanned": user_id in banned_ids,
            }
        )
    return {"users": out}


@app.get("/api/users/{user_id}")
async def api_user_detail(request: Request, user_id: str):
    bot_token = env_required("DISCORD_BOT_TOKEN")

    user_url = f"https://discord.com/api/users/{user_id}"
    user_resp = requests.get(user_url, headers={"Authorization": f"Bot {bot_token}"}, timeout=20)
    if user_resp.status_code >= 400:
        msg = user_resp.text[:500]
        raise HTTPException(status_code=502, detail=f"Discord user fetch failed {user_resp.status_code}: {msg}")
    user = user_resp.json()

    tag_info = discord_member_roles_tagged(user_id=user_id)
    role_tag = tag_info.get("tag") or "—"

    profile = _get_profile(user_id)

    return {
        "rank": role_tag,
        "name": user.get("global_name") or user.get("username") or "User",
        "id": user_id,
        "discordUserUrl": f"https://discord.com/users/{user_id}",
        "avatarUrl": user.get("avatar")
        and f"https://cdn.discordapp.com/avatars/{user_id}/{user.get('avatar')}?size=256",
        "bio": profile.get("bio", ""),
        "links": profile.get("links", []),
        "socials": profile.get("socials", {}),
        "customStatus": profile.get("customStatus", ""),
    }


class ProfileUpdate(BaseModel):
    bio: str = ""
    links: list[dict[str, str]] = []
    socials: dict[str, str] = {}
    custom_status: str = Field(default="", alias="customStatus")


@app.get("/api/profiles/{user_id}")
async def api_get_profile(request: Request, user_id: str):
    profile = _get_profile(user_id)
    return {
        "id": user_id,
        "bio": profile.get("bio", ""),
        "links": profile.get("links", []),
        "socials": profile.get("socials", {}),
        "customStatus": profile.get("customStatus", ""),
    }


@app.put("/api/profiles/{user_id}")
async def api_update_profile(request: Request, user_id: str, body: ProfileUpdate):
    token = require_discord_access_token(request)
    me = discord_get("https://discord.com/api/users/@me", token=f"Bearer {token}")
    if me.get("id") != user_id:
        raise HTTPException(status_code=403, detail="You can only edit your own profile")

    profile = _get_profile(user_id)
    profile["bio"] = body.bio
    profile["links"] = body.links
    profile["socials"] = body.socials
    profile["customStatus"] = body.custom_status
    _set_profile(user_id, profile)

    _add_admin_log("profile_update", f"User {user_id} updated their profile", user_id)

    return {"status": "ok"}


class AppealSubmit(BaseModel):
    discord_id: str = Field(default="", alias="discordId")
    discord_tag: str = Field(default="", alias="discordTag")
    ban_reason: str = Field(default="", alias="banReason")
    appeal_type: str = Field(default="", alias="appealType")
    appeal_text: str = Field(default="", alias="appealText")
    evidence: str = ""


@app.post("/api/appeals")
async def api_submit_appeal(request: Request, body: AppealSubmit):
    appeals = _load_appeals()

    existing = [
        a for a in appeals if a.get("discordId") == body.discord_id and a.get("status") in ("pending", "reviewing")
    ]
    if existing:
        raise HTTPException(status_code=409, detail="У вас уже есть активная апелляция")

    appeal = {
        "id": str(uuid.uuid4())[:12],
        "discordId": body.discord_id,
        "discordTag": body.discord_tag,
        "banReason": body.ban_reason,
        "appealType": body.appeal_type,
        "appealText": body.appeal_text,
        "evidence": body.evidence,
        "status": "pending",
        "submittedAt": datetime.now(UTC).isoformat(),
        "reviewedAt": None,
        "adminComment": None,
    }

    appeals.append(appeal)
    _save_appeals(appeals)

    _add_admin_log("appeal_submitted", f"Appeal from {body.discord_tag} ({body.discord_id})", body.discord_id)
    _send_discord_webhook(
        f"**Новая апелляция**\n"
        f"Пользователь: {body.discord_tag} (`{body.discord_id}`)\n"
        f"Тип: {body.appeal_type}\n"
        f"Причина бана: {body.ban_reason or 'Не указана'}"
    )

    return {"status": "ok", "id": appeal["id"]}


@app.get("/api/appeals/{discord_id}")
async def api_get_appeal(request: Request, discord_id: str):
    appeals = _load_appeals()
    user_appeals = [a for a in appeals if a.get("discordId") == discord_id]
    if not user_appeals:
        raise HTTPException(status_code=404, detail="Appeals not found")
    return {"appeals": user_appeals}


@app.get("/api/appeals")
async def api_list_appeals(request: Request):
    _require_admin(request)

    appeals = _load_appeals()
    return {"appeals": sorted(appeals, key=lambda a: a.get("submittedAt", ""), reverse=True)}


class AppealAction(BaseModel):
    appeal_id: str = Field(default="", alias="appealId")
    action: str
    comment: str = ""


@app.post("/api/admin/appeals/action")
async def api_admin_appeal_action(request: Request, body: AppealAction):
    _require_admin(request)

    appeals = _load_appeals()
    target = None
    for a in appeals:
        if a.get("id") == body.appeal_id:
            target = a
            break

    if not target:
        raise HTTPException(status_code=404, detail="Appeal not found")

    if body.action not in ("approve", "reject", "review"):
        raise HTTPException(status_code=400, detail="Invalid action")

    status_map = {"approve": "approved", "reject": "rejected", "review": "reviewing"}
    target["status"] = status_map[body.action]
    target["reviewedAt"] = datetime.now(UTC).isoformat()
    if body.comment:
        target["adminComment"] = body.comment

    _save_appeals(appeals)

    action_labels = {"approve": "одобрена", "reject": "отклонена", "review": "взята на рассмотрение"}
    label = action_labels[body.action]

    _add_admin_log("appeal_action", f"Appeal {body.appeal_id} {label}: {body.comment or 'без комментария'}", "admin")
    _send_discord_webhook(
        f"**Апелляция {label}**\n"
        f"ID: `{body.appeal_id}`\n"
        f"Пользователь: `{target.get('discordId')}`\n"
        f"Комментарий: {body.comment or 'Нет'}"
    )

    return {"status": "ok"}


@app.get("/api/admin/connected")
async def api_admin_connected(request: Request):
    _require_admin(request)
    bot_token = env_required("DISCORD_BOT_TOKEN")
    guild_id = env_required("DISCORD_GUILD_ID")
    role_map = parse_role_tag_map(os.environ.get("DISCORD_ROLE_TAG_MAP"))
    if not role_map:
        raise HTTPException(status_code=500, detail="DISCORD_ROLE_TAG_MAP is empty")

    page_limit = int(env_optional("DISCORD_MEMBERS_LIMIT", "100"))
    url = f"https://discord.com/api/guilds/{guild_id}/members"
    params = {"limit": min(page_limit, 1000)}

    resp = requests.get(url, headers={"Authorization": f"Bot {bot_token}"}, params=params, timeout=25)
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502, detail=f"Discord list members failed {resp.status_code}: {resp.text[:300]}"
        )

    members = resp.json()

    out = []
    for m in members:
        user = m.get("user") or {}
        user_id = user.get("id")
        if not user_id:
            continue

        roles = m.get("roles") or []
        mapped = [role_map.get(str(r)) for r in roles if str(r) in role_map]
        if not mapped:
            continue

        rank = mapped[0]
        out.append(
            {
                "rank": rank,
                "name": user.get("global_name") or user.get("username") or "User",
                "id": user_id,
                "discordUserUrl": f"https://discord.com/users/{user_id}",
                "avatarUrl": user.get("avatar")
                and f"https://cdn.discordapp.com/avatars/{user_id}/{user.get('avatar')}?size=128",
            }
        )
    return {"users": out}


@app.get("/api/admin/ranks")
async def api_admin_ranks(request: Request):
    _require_admin(request)
    bot_token = env_required("DISCORD_BOT_TOKEN")
    guild_id = env_required("DISCORD_GUILD_ID")
    role_map = parse_role_tag_map(os.environ.get("DISCORD_ROLE_TAG_MAP"))

    page_limit = int(env_optional("DISCORD_MEMBERS_LIMIT", "200"))
    url = f"https://discord.com/api/guilds/{guild_id}/members"
    params = {"limit": min(page_limit, 1000)}

    resp = requests.get(url, headers={"Authorization": f"Bot {bot_token}"}, params=params, timeout=25)
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502, detail=f"Discord list members failed {resp.status_code}: {resp.text[:300]}"
        )

    members = resp.json()

    rank_members: dict[str, list[dict]] = {}
    for role_id, rank_name in role_map.items():
        rank_members[rank_name] = []

    for m in members:
        user = m.get("user") or {}
        user_id = user.get("id")
        if not user_id:
            continue
        roles = m.get("roles") or []
        for r in roles:
            rank_name = role_map.get(str(r))
            if rank_name:
                rank_members[rank_name].append({
                    "id": user_id,
                    "name": user.get("global_name") or user.get("username") or "User",
                    "avatarUrl": user.get("avatar")
                    and f"https://cdn.discordapp.com/avatars/{user_id}/{user.get('avatar')}?size=64",
                })
                break

    ranks = [{"name": name, "members": members} for name, members in rank_members.items() if members]
    return {"ranks": ranks}


@app.get("/api/admin/logs")
async def api_admin_logs(request: Request):
    _require_admin(request)
    return {"logs": list(reversed(_admin_logs))}


@app.get("/api/stats")
async def api_stats(request: Request):
    try:
        bot_token = env_required("DISCORD_BOT_TOKEN")
        guild_id = env_required("DISCORD_GUILD_ID")

        guild_url = f"https://discord.com/api/guilds/{guild_id}?with_counts=true"
        resp = requests.get(guild_url, headers={"Authorization": f"Bot {bot_token}"}, timeout=20)
        if resp.status_code >= 400:
            g = {}
        else:
            g = resp.json()

        channels_url = f"https://discord.com/api/guilds/{guild_id}/channels"
        channels_resp = requests.get(channels_url, headers={"Authorization": f"Bot {bot_token}"}, timeout=20)
        channel_count = len(channels_resp.json()) if channels_resp.status_code < 400 else 0

        return {
            "memberCount": g.get("approximate_member_count") or 0,
            "onlineCount": g.get("approximate_presence_count") or 0,
            "channelCount": channel_count,
            "roleCount": len(g.get("roles") or []),
        }
    except Exception:
        return {"memberCount": 0, "onlineCount": 0, "channelCount": 0, "roleCount": 0}


@app.get("/api/admin/banned")
async def api_admin_banned(request: Request):
    _require_admin(request)
    return {"banned": _load_banned_users()}


class BanUserBody(BaseModel):
    discord_id: str = Field(default="", alias="discordId")
    discord_tag: str = Field(default="", alias="discordTag")
    reason: str = ""
    evidence: str = ""


@app.post("/api/admin/banned")
async def api_admin_ban_user(request: Request, body: BanUserBody):
    _require_admin(request)

    bans = _load_banned_users()
    existing = [b for b in bans if b.get("discordId") == body.discord_id]
    if existing:
        raise HTTPException(status_code=409, detail="User already banned")

    ban_entry = {
        "id": str(uuid.uuid4())[:12],
        "discordId": body.discord_id,
        "discordTag": body.discord_tag,
        "reason": body.reason,
        "evidence": body.evidence,
        "bannedAt": datetime.now(UTC).isoformat(),
    }

    bans.append(ban_entry)
    _save_banned_users(bans)

    _add_admin_log("user_banned", f"User {body.discord_tag} ({body.discord_id}) banned: {body.reason}", "admin")
    webhook_msg = f"**Пользователь забанен**\n{body.discord_tag} (`{body.discord_id}`)\n"
    webhook_msg += f"Причина: {body.reason or 'Не указана'}"
    _send_discord_webhook(webhook_msg)

    return {"status": "ok", "id": ban_entry["id"]}


@app.delete("/api/admin/banned/{discord_id}")
async def api_admin_unban_user(request: Request, discord_id: str):
    _require_admin(request)

    bans = _load_banned_users()
    bans = [b for b in bans if b.get("discordId") != discord_id]
    _save_banned_users(bans)

    _add_admin_log("user_unbanned", f"User {discord_id} unbanned", "admin")
    _send_discord_webhook(f"**Пользователь разбанен**\nID: `{discord_id}`")

    return {"status": "ok"}


_admin_html: str | None = None


@app.get("/admin", response_class=HTMLResponse)
async def admin_page(request: Request):
    token = request.session.get("discord_access_token")
    if not token:
        return RedirectResponse(url="/auth/discord")

    me = discord_get("https://discord.com/api/users/@me", token=f"Bearer {token}")
    user_id = me.get("id")
    if not user_id or not _is_user_admin(user_id=user_id):
        return HTMLResponse(
            content="""
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" type="text/css" href="/styles/style.css">
  <link rel="stylesheet" type="text/css" href="/styles/media.css">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <title>Нет доступа — The Fluff Network</title>
</head>
<body style="display:flex;align-items:center;justify-content:center;min-height:100vh;background:var(--bg);color:var(--text);font-family:Inter,sans-serif;padding:24px;text-align:center;">
  <div>
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom:16px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
    <h1 style="margin:0 0 8px;">Нет доступа</h1>
    <p style="color:var(--text-secondary);margin:0 0 24px;">Эта страница только для администраторов сервера.</p>
    <a class="button" href="/"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10l-8-8-8 8"/><path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9"/><path d="M9 21v-7h6v7"/><line x1="15" y1="4" x2="15" y2="6"/></svg> На главную</a>
  </div>
</body>
</html>
""",
            status_code=403,
        )

    global _admin_html
    if _admin_html is None:
        admin_path = PUBLIC_DIR / "admin.html"
        if admin_path.exists():
            _admin_html = admin_path.read_text("utf-8")
        else:
            _admin_html = "<h1>Admin panel not found</h1>"
    return _admin_html


if PUBLIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(PUBLIC_DIR), html=True), name="public")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000)
