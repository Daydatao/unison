from __future__ import annotations

import asyncio
import contextlib
import hmac
import os
import random
import re
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import (
    Cookie,
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.subsonic import SubsonicClient, SubsonicCredentials, SubsonicError

NAVIDROME_URL = os.environ.get("NAVIDROME_URL", "http://navidrome:4533").rstrip("/")
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "auto").lower()
HOST_COOKIE = "nj_host_session"
GUEST_COOKIE = "nj_guest_session"
HOST_SESSION_TTL_SEC = 60 * 60 * 24 * 14
GUEST_SESSION_TTL_SEC = 60 * 60 * 24
LOGIN_RATE_LIMIT = (15, 300.0)
JOIN_RATE_LIMIT = (20, 300.0)
ALLOWED_QUALITIES = {"flac", "mp3_320", "mp3_192", "opus_192"}

_rate_buckets: dict[str, list[float]] = {}


def _client_ip(request: Request) -> str:
    return request.client.host if request.client and request.client.host else "unknown"


def check_rate_limit(bucket: str, key: str, limit: int, window_sec: float) -> None:
    now = time.monotonic()
    full_key = f"{bucket}:{key}"
    hits = [t for t in _rate_buckets.get(full_key, ()) if now - t < window_sec]
    if len(hits) >= limit:
        _rate_buckets[full_key] = hits
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a moment and try again.")
    hits.append(now)
    _rate_buckets[full_key] = hits
    if len(_rate_buckets) > 500:
        stale = [k for k, v in _rate_buckets.items() if not v or now - v[-1] >= window_sec]
        for k in stale:
            _rate_buckets.pop(k, None)


def prune_expired_sessions() -> None:
    now = time.time()
    for sid in [k for k, v in host_sessions.items() if now - v.created_at > HOST_SESSION_TTL_SEC]:
        host_sessions.pop(sid, None)
    for tok in [k for k, v in guest_sessions.items() if now - v.created_at > GUEST_SESSION_TTL_SEC]:
        guest_sessions.pop(tok, None)


def _ws_origin_allowed(websocket: WebSocket) -> bool:
    origin = websocket.headers.get("origin")
    if not origin:
        return True
    try:
        origin_host = (urlparse(origin).hostname or "").lower()
    except Exception:
        return False
    if not origin_host:
        return False
    raw_host = websocket.headers.get("x-forwarded-host") or websocket.headers.get("host") or ""
    server_host = raw_host.split(",")[0].strip().rsplit(":", 1)[0].strip("[]").lower()
    if not server_host:
        return True
    return origin_host == server_host

STATIC_DIR = Path(__file__).parent / "static"


def now_ms() -> int:
    return int(time.time() * 1000)


_RADIO_SUFFIX_RE = re.compile(r"\s*\(radio\)$", re.IGNORECASE)


def canonical_owner(added_by: Any) -> str:
    """Treat '<user>' and '<user> (Radio)' as the same contributor for Fair Queue."""
    raw = str(added_by or "?").strip()
    base = _RADIO_SUFFIX_RE.sub("", raw).strip()
    return (base or raw).lower()


def is_secure_request(request: Request) -> bool:
    if COOKIE_SECURE == "true":
        return True
    if COOKIE_SECURE == "false":
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    return proto == "https"


@dataclass
class HostSession:
    session_id: str
    creds: SubsonicCredentials
    created_at: float = field(default_factory=time.time)


@dataclass
class GuestSession:
    token: str
    guest_id: str
    room_id: str
    nickname: str
    invite_token: str
    created_at: float = field(default_factory=time.time)


@dataclass
class ListenerConn:
    client_id: str
    nickname: str
    is_host: bool
    ws: WebSocket
    quality: str = "flac"
    joined_at: float = field(default_factory=time.time)
    last_reaction_at: float = 0.0


@dataclass
class Room:
    room_id: str
    name: str
    host_username: str
    host_creds: SubsonicCredentials
    invite_token: str
    created_at: float = field(default_factory=time.time)
    guests_can_control: bool = True
    guests_can_queue: bool = True
    scrobble_enabled: bool = True
    fair_queue: bool = False
    auto_dj: bool = False
    vote_skip_enabled: bool = False
    max_listeners: int = 12

    queue: list[dict[str, Any]] = field(default_factory=list)
    history: list[dict[str, Any]] = field(default_factory=list)
    queue_index: int = -1
    is_playing: bool = False
    position_ms: int = 0
    updated_at_ms: int = field(default_factory=now_ms)
    repeat_mode: str = "off"  # off | all | one
    crossfade_sec: int = 0  # 0..10
    seq: int = 0

    # Server-side host scrobble tracking (counts actual playback time, immune to seeks)
    scrobble_qid: str | None = None
    scrobble_track_id: str | None = None
    scrobble_started_at_ms: int = 0
    scrobble_played_ms: float = 0.0
    scrobble_now_playing_sent: bool = False
    scrobble_submitted: bool = False
    last_tick_ms: int = field(default_factory=now_ms)
    auto_dj_loading: bool = False

    listeners: dict[str, ListenerConn] = field(default_factory=dict)
    kicked_guest_ids: set[str] = field(default_factory=set)
    skip_votes: set[str] = field(default_factory=set)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def vote_skip_needed(self) -> int:
        has_host = any(c.is_host for c in self.listeners.values())
        guest_count = sum(1 for c in self.listeners.values() if not c.is_host)
        unique_voters = (1 if has_host else 0) + guest_count
        return max(1, (unique_voters // 2) + 1)

    def current_track(self) -> dict[str, Any] | None:
        if 0 <= self.queue_index < len(self.queue):
            return self.queue[self.queue_index]
        return None

    def reset_scrobble_state(self) -> None:
        self.scrobble_qid = None
        self.scrobble_track_id = None
        self.scrobble_started_at_ms = 0
        self.scrobble_played_ms = 0.0
        self.scrobble_now_playing_sent = False
        self.scrobble_submitted = False
        self.skip_votes.clear()

    def interleave_fair_queue(self) -> None:
        """Round-robin interleave upcoming tracks (queue[1:]) by contributor."""
        if len(self.queue) <= 2:
            return
        cur = self.queue[0]
        upcoming = self.queue[1:]
        buckets: dict[str, list[dict[str, Any]]] = {}
        order: list[str] = []
        for tr in upcoming:
            owner = canonical_owner(tr.get("added_by"))
            if owner not in buckets:
                buckets[owner] = []
                order.append(owner)
            buckets[owner].append(tr)
        if len(order) <= 1:
            return
        # If the currently playing track belongs to the first contributor, rotate them to the back
        # so the next contributor gets their turn immediately.
        cur_owner = canonical_owner(cur.get("added_by"))
        if order[0] == cur_owner:
            order = order[1:] + [order[0]]
        result: list[dict[str, Any]] = []
        while True:
            progressed = False
            for owner in order:
                if buckets[owner]:
                    result.append(buckets[owner].pop(0))
                    progressed = True
            if not progressed:
                break
        self.queue = [cur] + result

    def push_history(self, track: dict[str, Any] | None) -> None:
        if not track:
            return
        entry = dict(track)
        entry["played_at_ms"] = now_ms()
        self.history.insert(0, entry)
        if len(self.history) > 200:
            del self.history[200:]

    def current_position_ms(self, ts_ms: int | None = None) -> int:
        ref = ts_ms if ts_ms is not None else now_ms()
        if not self.is_playing:
            return max(0, self.position_ms)
        return max(0, self.position_ms + max(0, ref - self.updated_at_ms))

    def to_state(self, for_host: bool = False) -> dict[str, Any]:
        ts = now_ms()
        data: dict[str, Any] = {
            "room_id": self.room_id,
            "name": self.name,
            "host_username": self.host_username,
            "guests_can_control": self.guests_can_control,
            "guests_can_queue": self.guests_can_queue,
            "scrobble_enabled": self.scrobble_enabled,
            "fair_queue": self.fair_queue,
            "auto_dj": self.auto_dj,
            "vote_skip_enabled": self.vote_skip_enabled,
            "skip_votes": sorted(self.skip_votes),
            "skip_votes_needed": self.vote_skip_needed(),
            "max_listeners": self.max_listeners,
            "queue": self.queue,
            "history": self.history,
            "queue_index": self.queue_index,
            "current_track": self.current_track(),
            "is_playing": self.is_playing,
            "position_ms": self.current_position_ms(ts),
            "updated_at_ms": ts,
            "repeat_mode": self.repeat_mode,
            "crossfade_sec": self.crossfade_sec,
            "seq": self.seq,
            "listeners": [
                {
                    "client_id": c.client_id,
                    "nickname": c.nickname,
                    "is_host": c.is_host,
                    "quality": c.quality,
                }
                for c in self.listeners.values()
            ],
        }
        if for_host:
            data["invite_token"] = self.invite_token
        return data

    async def broadcast_state(self) -> None:
        self.seq += 1
        host_payload = {"type": "state", "state": self.to_state(for_host=True), "server_now": now_ms()}
        guest_payload = {"type": "state", "state": self.to_state(for_host=False), "server_now": now_ms()}
        dead: list[str] = []
        for cid, conn in list(self.listeners.items()):
            try:
                await conn.ws.send_json(host_payload if conn.is_host else guest_payload)
            except Exception:
                dead.append(cid)
        for cid in dead:
            self.listeners.pop(cid, None)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class CreateRoomRequest(BaseModel):
    name: str = Field(default="Listening Session", min_length=1, max_length=80)
    guests_can_control: bool = True
    guests_can_queue: bool = True
    scrobble_enabled: bool = True
    fair_queue: bool = False
    auto_dj: bool = False
    vote_skip_enabled: bool = False
    max_listeners: int = Field(default=12, ge=2, le=50)


class JoinRoomRequest(BaseModel):
    invite_token: str = Field(min_length=8, max_length=128)
    nickname: str = Field(min_length=1, max_length=32)


class RoomSettingsRequest(BaseModel):
    guests_can_control: bool | None = None
    guests_can_queue: bool | None = None
    scrobble_enabled: bool | None = None
    fair_queue: bool | None = None
    auto_dj: bool | None = None
    vote_skip_enabled: bool | None = None
    name: str | None = Field(default=None, min_length=1, max_length=80)


class QueueAddRequest(BaseModel):
    track_ids: list[str] = Field(min_length=1, max_length=250)
    mode: str = Field(default="append")  # append | next | play_now | replace
    insert_index: int | None = None


class ControlRequest(BaseModel):
    action: str  # play | pause | toggle | seek | next | prev | jump | remove | move | clear | clear_history | shuffle | dedupe | fair_queue | auto_dj | repeat | crossfade
    position_ms: int | None = None
    index: int | None = None
    to_index: int | None = None
    repeat_mode: str | None = None
    crossfade_sec: int | None = Field(default=None, ge=0, le=10)
    enabled: bool | None = None


subsonic = SubsonicClient(NAVIDROME_URL)
host_sessions: dict[str, HostSession] = {}
guest_sessions: dict[str, GuestSession] = {}
rooms: dict[str, Room] = {}
_auto_advance_task: asyncio.Task[None] | None = None


async def fetch_similar_with_fallback(
    room: Room,
    seed_song_id: str,
    count: int = 8,
    exclude_ids: set[str] | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Fetch similar songs via Subsonic; fallback to same artist or random library songs."""
    excluded = set(exclude_ids or set())
    excluded.add(seed_song_id)
    picked: list[dict[str, Any]] = []
    seen: set[str] = set(excluded)
    source = "similar"

    def take(candidates: list[dict[str, Any]]) -> None:
        for s in candidates:
            sid = s.get("id")
            if not sid or sid in seen:
                continue
            seen.add(sid)
            picked.append(s)
            if len(picked) >= count:
                break

    sim = await subsonic.get_similar_songs(room.host_creds, seed_song_id, count=max(15, count * 3))
    take(sim)

    if len(picked) < count:
        # Try other tracks by the same artist
        try:
            seed_song = await subsonic.get_song(room.host_creds, seed_song_id)
            if seed_song.get("artistId"):
                art = await subsonic.get_artist(room.host_creds, seed_song["artistId"])
                albums = list(art.get("albums", []))
                random.shuffle(albums)
                for al in albums[:3]:
                    alb_detail = await subsonic.get_album(room.host_creds, al["id"])
                    songs = list(alb_detail.get("songs", []))
                    random.shuffle(songs)
                    take(songs)
                    if len(picked) >= count:
                        break
                if picked and not sim:
                    source = "artist"
        except Exception:
            pass

    if len(picked) < count:
        try:
            rnd = await subsonic.get_random_songs(room.host_creds, size=max(15, count * 2))
            take(rnd)
            if not sim and source == "similar":
                source = "random"
        except Exception:
            pass

    return picked[:count], source


async def maybe_trigger_auto_dj(room: Room, count: int = 5) -> None:
    if not room.auto_dj or room.auto_dj_loading:
        return
    if len(room.queue) > 1:
        return
    seed = room.current_track() or (room.history[0] if room.history else None)
    if not seed or not seed.get("id"):
        return
    room.auto_dj_loading = True
    try:
        exclude_ids = {t.get("id", "") for t in room.queue} | {t.get("id", "") for t in room.history[:40]}
        tracks, _ = await fetch_similar_with_fallback(room, seed["id"], count=count, exclude_ids=exclude_ids)
        if not tracks:
            return
        async with room.lock:
            if not room.auto_dj:
                return
            existing = {t.get("id") for t in room.queue}
            fresh: list[dict[str, Any]] = []
            for s in tracks:
                if s.get("id") in existing:
                    continue
                s = dict(s)
                s["added_by"] = "Auto-DJ"
                s["qid"] = secrets.token_hex(4)
                fresh.append(s)
            if not fresh:
                return
            was_empty = len(room.queue) == 0
            room.queue.extend(fresh)
            if was_empty:
                room.queue_index = 0
                room.position_ms = 0
                room.is_playing = True
                room.updated_at_ms = now_ms()
            await room.broadcast_state()
    except Exception as exc:
        print(f"[auto_dj] error in room {room.room_id}: {exc}", flush=True)
    finally:
        room.auto_dj_loading = False


async def advance_room_track(room: Room) -> None:
    """Advance queue by one track (caller holds room.lock)."""
    ts = now_ms()
    if room.repeat_mode == "one" and room.queue:
        room.queue[0]["qid"] = secrets.token_hex(4)
        room.position_ms = 0
        room.updated_at_ms = ts
        room.reset_scrobble_state()
    elif len(room.queue) > 1:
        played = room.queue.pop(0)
        room.push_history(played)
        if room.repeat_mode == "all":
            requeue = dict(played)
            requeue["qid"] = secrets.token_hex(4)
            room.queue.append(requeue)
        room.queue_index = 0
        room.position_ms = 0
        room.updated_at_ms = ts
        room.reset_scrobble_state()
    elif room.repeat_mode == "all" and len(room.queue) == 1:
        room.push_history(room.queue[0])
        room.queue[0]["qid"] = secrets.token_hex(4)
        room.position_ms = 0
        room.updated_at_ms = ts
        room.reset_scrobble_state()
    elif room.queue:
        played = room.queue.pop(0)
        room.push_history(played)
        room.queue_index = -1
        room.is_playing = False
        room.position_ms = 0
        room.updated_at_ms = ts
        room.reset_scrobble_state()
    await room.broadcast_state()
    if room.auto_dj and len(room.queue) <= 1:
        asyncio.create_task(maybe_trigger_auto_dj(room))


async def auto_advance_loop() -> None:
    last_prune_at = time.monotonic()
    while True:
        await asyncio.sleep(0.25)
        now_m = time.monotonic()
        if now_m - last_prune_at >= 600.0:
            last_prune_at = now_m
            prune_expired_sessions()
        ts = now_ms()
        for room in list(rooms.values()):
            dt = max(0, min(1500, ts - room.last_tick_ms))
            room.last_tick_ms = ts
            if not room.is_playing:
                continue
            track = room.current_track()
            if not track:
                continue

            # --- Host Scrobble Tracking (Navidrome -> ListenBrainz / MusicBrainz) ---
            qid = str(track.get("qid") or track.get("id") or "")
            if room.scrobble_qid != qid:
                room.scrobble_qid = qid
                room.scrobble_track_id = str(track.get("id") or "")
                room.scrobble_started_at_ms = ts
                room.scrobble_played_ms = 0.0
                room.scrobble_now_playing_sent = False
                room.scrobble_submitted = False
            room.scrobble_played_ms += dt

            dur_sec = int(track.get("duration") or 0)
            if room.scrobble_enabled and room.scrobble_track_id:
                if not room.scrobble_now_playing_sent:
                    room.scrobble_now_playing_sent = True
                    asyncio.create_task(
                        subsonic.scrobble(room.host_creds, room.scrobble_track_id, submission=False)
                    )
                if not room.scrobble_submitted and (dur_sec >= 30 or dur_sec == 0):
                    threshold_ms = min(dur_sec * 500, 240_000) if dur_sec > 0 else 30_000
                    if room.scrobble_played_ms >= threshold_ms:
                        room.scrobble_submitted = True
                        asyncio.create_task(
                            subsonic.scrobble(
                                room.host_creds,
                                room.scrobble_track_id,
                                submission=True,
                                time_ms=room.scrobble_started_at_ms,
                            )
                        )

            # Pre-seed Auto-DJ early so gapless / crossfade has the next track ready
            if room.auto_dj and len(room.queue) <= 1 and not room.auto_dj_loading:
                asyncio.create_task(maybe_trigger_auto_dj(room))

            dur_ms = dur_sec * 1000
            if dur_ms <= 0:
                continue
            has_next = (
                room.repeat_mode == "one"
                or len(room.queue) > 1
                or (room.repeat_mode == "all" and len(room.queue) > 0)
            )
            cf_ms = int(room.crossfade_sec) * 1000
            if has_next and cf_ms > 0 and dur_ms > cf_ms + 4000:
                trigger_ms = dur_ms - cf_ms
            else:
                trigger_ms = dur_ms + 500

            pos_ms = room.current_position_ms(ts)
            if pos_ms >= trigger_ms:
                async with room.lock:
                    if not room.is_playing:
                        continue
                    cur = room.current_track()
                    if not cur or cur.get("qid") != track.get("qid"):
                        continue
                    await advance_room_track(room)


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI):
    global _auto_advance_task
    _auto_advance_task = asyncio.create_task(auto_advance_loop())
    try:
        yield
    finally:
        if _auto_advance_task:
            _auto_advance_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await _auto_advance_task
        await subsonic.close()


app = FastAPI(title="Unison", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    return resp


def get_host_session(host_cookie: str | None) -> HostSession | None:
    if not host_cookie:
        return None
    hs = host_sessions.get(host_cookie)
    if not hs:
        return None
    if time.time() - hs.created_at > HOST_SESSION_TTL_SEC:
        host_sessions.pop(host_cookie, None)
        return None
    return hs


def get_guest_session(guest_cookie: str | None, room: Room) -> GuestSession | None:
    if not guest_cookie:
        return None
    gs = guest_sessions.get(guest_cookie)
    if not gs:
        return None
    if time.time() - gs.created_at > GUEST_SESSION_TTL_SEC:
        guest_sessions.pop(guest_cookie, None)
        return None
    if gs.room_id != room.room_id:
        return None
    if gs.guest_id in room.kicked_guest_ids:
        return None
    if not hmac.compare_digest(gs.invite_token, room.invite_token):
        return None
    return gs


def authorize_room_member(
    room_id: str,
    host_cookie: str | None,
    guest_cookie: str | None,
    invite_param: str | None = None,
) -> tuple[Room, bool, str, str]:
    """Returns (room, is_host, member_id, nickname) or raises 403/404."""
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found or closed.")

    hs = get_host_session(host_cookie)
    if hs and hs.creds.username == room.host_username:
        return room, True, f"host:{hs.creds.username}", hs.creds.username

    gs = get_guest_session(guest_cookie, room)
    if gs:
        return room, False, gs.guest_id, gs.nickname

    if invite_param and hmac.compare_digest(invite_param, room.invite_token):
        return room, False, "invite-preview", "Guest"

    raise HTTPException(status_code=403, detail="A valid invite link is required.")


@app.get("/robots.txt", response_class=PlainTextResponse)
async def robots() -> str:
    return "User-agent: *\nDisallow: /\n"


@app.get("/favicon.ico")
async def favicon() -> Response:
    return Response(status_code=204)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {"ok": True, "rooms": len(rooms)}


# ---------- Auth & Host Room Management ----------

@app.post("/api/auth/login")
async def login(payload: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    check_rate_limit("login", _client_ip(request), *LOGIN_RATE_LIMIT)
    prune_expired_sessions()
    creds = SubsonicCredentials(username=payload.username.strip(), password=payload.password)
    ok = await subsonic.ping(creds)
    if not ok:
        raise HTTPException(status_code=401, detail="Navidrome login failed.")
    sid = secrets.token_urlsafe(32)
    host_sessions[sid] = HostSession(session_id=sid, creds=creds)
    response.set_cookie(
        key=HOST_COOKIE,
        value=sid,
        httponly=True,
        samesite="lax",
        secure=is_secure_request(request),
        max_age=HOST_SESSION_TTL_SEC,
    )
    return {"ok": True, "username": creds.username}


@app.post("/api/auth/logout")
async def logout(response: Response, nj_host_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    if nj_host_session:
        host_sessions.pop(nj_host_session, None)
    response.delete_cookie(HOST_COOKIE)
    return {"ok": True}


@app.get("/api/auth/me")
async def me(nj_host_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    if not hs:
        return {"authenticated": False}
    my_rooms = [
        {
            "room_id": r.room_id,
            "name": r.name,
            "listeners": len(r.listeners),
            "invite_token": r.invite_token,
            "is_playing": r.is_playing,
            "current_track": r.current_track(),
        }
        for r in rooms.values()
        if r.host_username == hs.creds.username
    ]
    return {"authenticated": True, "username": hs.creds.username, "rooms": my_rooms}


@app.post("/api/rooms")
async def create_room(payload: CreateRoomRequest, nj_host_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    if not hs:
        raise HTTPException(status_code=401, detail="Host login required.")
    room_id = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].lower()
    while room_id in rooms:
        room_id = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].lower()
    invite_token = secrets.token_urlsafe(24)
    room = Room(
        room_id=room_id,
        name=payload.name.strip(),
        host_username=hs.creds.username,
        host_creds=hs.creds,
        invite_token=invite_token,
        guests_can_control=payload.guests_can_control,
        guests_can_queue=payload.guests_can_queue,
        scrobble_enabled=payload.scrobble_enabled,
        fair_queue=payload.fair_queue,
        auto_dj=payload.auto_dj,
        vote_skip_enabled=payload.vote_skip_enabled,
        max_listeners=payload.max_listeners,
    )
    rooms[room_id] = room
    return {
        "room_id": room.room_id,
        "name": room.name,
        "invite_token": room.invite_token,
    }


@app.delete("/api/rooms/{room_id}")
async def close_room(room_id: str, nj_host_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    if not hs or hs.creds.username != room.host_username:
        raise HTTPException(status_code=403, detail="Only the host can close the room.")
    rooms.pop(room_id, None)
    for k, gs in list(guest_sessions.items()):
        if gs.room_id == room_id:
            guest_sessions.pop(k, None)
    for conn in list(room.listeners.values()):
        with contextlib.suppress(Exception):
            await conn.ws.send_json({"type": "closed", "reason": "The host closed the room."})
            await conn.ws.close(code=4000)
    room.listeners.clear()
    return {"ok": True}


@app.post("/api/rooms/{room_id}/rotate-invite")
async def rotate_invite(room_id: str, nj_host_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    if not hs or hs.creds.username != room.host_username:
        raise HTTPException(status_code=403, detail="Only the host can rotate the invite link.")
    async with room.lock:
        room.invite_token = secrets.token_urlsafe(24)
        # Invalidate old guest sessions & disconnect guests from revoked link
        for k, gs in list(guest_sessions.items()):
            if gs.room_id == room_id:
                guest_sessions.pop(k, None)
        for cid, conn in list(room.listeners.items()):
            if not conn.is_host:
                room.listeners.pop(cid, None)
                with contextlib.suppress(Exception):
                    await conn.ws.send_json({"type": "kicked", "reason": "Invite link was rotated."})
                    await conn.ws.close(code=4003)
        await room.broadcast_state()
    return {"ok": True, "invite_token": room.invite_token}


@app.patch("/api/rooms/{room_id}/settings")
async def update_settings(
    room_id: str,
    payload: RoomSettingsRequest,
    nj_host_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    if not hs or hs.creds.username != room.host_username:
        raise HTTPException(status_code=403, detail="Only the host can change settings.")
    async with room.lock:
        if payload.guests_can_control is not None:
            room.guests_can_control = payload.guests_can_control
        if payload.guests_can_queue is not None:
            room.guests_can_queue = payload.guests_can_queue
        if payload.scrobble_enabled is not None:
            room.scrobble_enabled = payload.scrobble_enabled
        if payload.fair_queue is not None:
            room.fair_queue = payload.fair_queue
            if room.fair_queue:
                room.interleave_fair_queue()
        if payload.auto_dj is not None:
            room.auto_dj = payload.auto_dj
        if payload.vote_skip_enabled is not None:
            room.vote_skip_enabled = payload.vote_skip_enabled
            if not room.vote_skip_enabled:
                room.skip_votes.clear()
        if payload.name is not None:
            room.name = payload.name.strip()
        await room.broadcast_state()
    if room.auto_dj and len(room.queue) <= 1:
        asyncio.create_task(maybe_trigger_auto_dj(room))
    return {"ok": True}


@app.post("/api/rooms/{room_id}/kick/{client_id}")
async def kick_listener(
    room_id: str,
    client_id: str,
    nj_host_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    hs = get_host_session(nj_host_session)
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    if not hs or hs.creds.username != room.host_username:
        raise HTTPException(status_code=403, detail="Only the host can remove listeners.")
    async with room.lock:
        conn = room.listeners.pop(client_id, None)
        if conn and not conn.is_host:
            room.kicked_guest_ids.add(client_id)
            for k, gs in list(guest_sessions.items()):
                if gs.room_id == room_id and gs.guest_id == client_id:
                    guest_sessions.pop(k, None)
            with contextlib.suppress(Exception):
                await conn.ws.send_json({"type": "kicked", "reason": "You were removed by the host."})
                await conn.ws.close(code=4003)
            await room.broadcast_state()
    return {"ok": True}


# ---------- Invite-Only Guest Join & Room Info ----------

@app.get("/api/rooms/{room_id}/check")
async def check_room(
    room_id: str,
    invite: str | None = Query(default=None),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found or already closed.")

    hs = get_host_session(nj_host_session)
    if hs and hs.creds.username == room.host_username:
        return {
            "access": "host",
            "room_id": room.room_id,
            "name": room.name,
            "host_username": room.host_username,
            "nickname": hs.creds.username,
            "invite_token": room.invite_token,
        }

    gs = get_guest_session(nj_guest_session, room)
    if gs:
        return {
            "access": "guest",
            "room_id": room.room_id,
            "name": room.name,
            "host_username": room.host_username,
            "nickname": gs.nickname,
            "client_id": gs.guest_id,
        }

    if invite and hmac.compare_digest(invite, room.invite_token):
        return {
            "access": "invite_valid",
            "room_id": room.room_id,
            "name": room.name,
            "host_username": room.host_username,
            "listeners": len(room.listeners),
            "max_listeners": room.max_listeners,
        }

    raise HTTPException(status_code=403, detail="Invite link is invalid or expired.")


@app.post("/api/rooms/{room_id}/join")
async def join_room(
    room_id: str,
    payload: JoinRoomRequest,
    request: Request,
    response: Response,
) -> dict[str, Any]:
    check_rate_limit("join", f"{room_id}:{_client_ip(request)}", *JOIN_RATE_LIMIT)
    prune_expired_sessions()
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found or closed.")
    if not hmac.compare_digest(payload.invite_token, room.invite_token):
        raise HTTPException(status_code=403, detail="Invalid invite link.")
    unique_listeners = {"host" if c.is_host else c.client_id for c in room.listeners.values()}
    if len(unique_listeners) >= room.max_listeners:
        raise HTTPException(status_code=403, detail="Room is full.")

    nickname = payload.nickname.strip()
    if not nickname:
        raise HTTPException(status_code=400, detail="Please enter a nickname.")

    guest_id = f"g:{secrets.token_hex(6)}"
    token = secrets.token_urlsafe(32)
    guest_sessions[token] = GuestSession(
        token=token,
        guest_id=guest_id,
        room_id=room_id,
        nickname=nickname,
        invite_token=room.invite_token,
    )
    response.set_cookie(
        key=GUEST_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        secure=is_secure_request(request),
        max_age=GUEST_SESSION_TTL_SEC,
    )
    return {"ok": True, "room_id": room.room_id, "nickname": nickname, "guest_id": guest_id}


# ---------- Library Browsing (Scoped Strictly to Room Members) ----------

def require_browse_permission(room: Room, is_host: bool) -> None:
    if not is_host and not room.guests_can_queue:
        raise HTTPException(status_code=403, detail="Only the host can currently search & queue songs.")


@app.get("/api/rooms/{room_id}/search")
async def room_search(
    room_id: str,
    q: str = Query(min_length=1, max_length=120),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    try:
        return await subsonic.search(room.host_creds, q.strip())
    except SubsonicError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/rooms/{room_id}/playlists")
async def room_playlists(
    room_id: str,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    return {"playlists": await subsonic.get_playlists(room.host_creds)}


@app.get("/api/rooms/{room_id}/playlists/{playlist_id}")
async def room_playlist_detail(
    room_id: str,
    playlist_id: str,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    return await subsonic.get_playlist(room.host_creds, playlist_id)


@app.get("/api/rooms/{room_id}/albums/recent")
async def room_recent_albums(
    room_id: str,
    kind: str = Query(default="newest"),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    safe_kind = kind if kind in {"newest", "recent", "frequent", "random"} else "newest"
    return {"albums": await subsonic.get_recent_albums(room.host_creds, safe_kind, size=24)}


@app.get("/api/rooms/{room_id}/albums/{album_id}")
async def room_album_detail(
    room_id: str,
    album_id: str,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    return await subsonic.get_album(room.host_creds, album_id)


@app.get("/api/rooms/{room_id}/artists/{artist_id}")
async def room_artist_detail(
    room_id: str,
    artist_id: str,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    return await subsonic.get_artist(room.host_creds, artist_id)


@app.get("/api/rooms/{room_id}/lyrics/{song_id}")
async def room_song_lyrics(
    room_id: str,
    song_id: str,
    artist: str = Query(default=""),
    title: str = Query(default=""),
    album: str = Query(default=""),
    duration: int | None = Query(default=None),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, _, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    return await subsonic.get_lyrics(
        room.host_creds,
        song_id,
        artist=artist,
        title=title,
        album=album,
        duration=duration,
    )


@app.get("/api/rooms/{room_id}/genres")
async def room_genres(
    room_id: str,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    return {"genres": await subsonic.get_genres(room.host_creds)}


@app.get("/api/rooms/{room_id}/discover")
async def room_discover(
    room_id: str,
    size: int = Query(default=30, ge=5, le=100),
    genre: str | None = Query(default=None),
    from_year: int | None = Query(default=None, ge=1900, le=2100),
    to_year: int | None = Query(default=None, ge=1900, le=2100),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    clean_genre = genre.strip() if genre and genre.strip() else None
    songs = await subsonic.get_random_songs(
        room.host_creds,
        size=size,
        genre=clean_genre,
        from_year=from_year,
        to_year=to_year,
    )
    if not songs and clean_genre and from_year is None and to_year is None:
        songs = await subsonic.get_songs_by_genre(room.host_creds, clean_genre, count=size)
    return {"songs": songs}


@app.post("/api/rooms/{room_id}/similar/{song_id}")
async def room_enqueue_similar(
    room_id: str,
    song_id: str,
    count: int = Query(default=5, ge=1, le=20),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, nickname = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)
    exclude_ids = {t.get("id", "") for t in room.queue} | {t.get("id", "") for t in room.history[:30]}
    tracks, source = await fetch_similar_with_fallback(room, song_id, count=count, exclude_ids=exclude_ids)
    if not tracks:
        raise HTTPException(status_code=404, detail="No similar tracks found.")
    async with room.lock:
        fresh: list[dict[str, Any]] = []
        for s in tracks:
            s = dict(s)
            s["added_by"] = f"{nickname} (Radio)"
            s["qid"] = secrets.token_hex(4)
            fresh.append(s)
        was_empty = len(room.queue) == 0
        room.queue.extend(fresh)
        if was_empty:
            room.queue_index = 0
            room.position_ms = 0
            room.is_playing = True
            room.updated_at_ms = now_ms()
            room.reset_scrobble_state()
        elif room.fair_queue:
            room.interleave_fair_queue()
        await room.broadcast_state()
    return {"ok": True, "added": len(fresh), "source": source}


# ---------- Queue & Playback Control ----------

@app.post("/api/rooms/{room_id}/queue")
async def queue_add(
    room_id: str,
    payload: QueueAddRequest,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, _, nickname = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    require_browse_permission(room, is_host)

    # Fetch metadata concurrently (capped concurrency)
    sem = asyncio.Semaphore(8)

    async def fetch_one(tid: str) -> dict[str, Any] | None:
        async with sem:
            try:
                s = await subsonic.get_song(room.host_creds, tid)
                s["added_by"] = nickname
                s["qid"] = secrets.token_hex(4)
                return s
            except Exception:
                return None

    fetched = [x for x in await asyncio.gather(*(fetch_one(tid) for tid in payload.track_ids)) if x]
    if not fetched:
        raise HTTPException(status_code=400, detail="No valid tracks found.")

    async with room.lock:
        if payload.mode == "replace":
            if not is_host and not room.guests_can_control:
                raise HTTPException(status_code=403, detail="Only the host can replace the queue.")
            if room.queue:
                room.push_history(room.queue[0])
            room.queue = list(fetched)
            room.queue_index = 0
            room.position_ms = 0
            room.is_playing = True
            room.updated_at_ms = now_ms()
            room.reset_scrobble_state()
        elif payload.mode == "play_now":
            if not is_host and not room.guests_can_control:
                raise HTTPException(status_code=403, detail="Only the host can play immediately.")
            if room.queue:
                old_cur = room.queue.pop(0)
                room.push_history(old_cur)
            room.queue[0:0] = fetched
            room.queue_index = 0
            room.position_ms = 0
            room.is_playing = True
            room.updated_at_ms = now_ms()
            room.reset_scrobble_state()
        elif payload.mode == "next":
            if not room.queue:
                room.queue.extend(fetched)
                room.queue_index = 0
                room.position_ms = 0
                room.is_playing = True
                room.updated_at_ms = now_ms()
                room.reset_scrobble_state()
            else:
                room.queue[1:1] = fetched
        elif payload.insert_index is not None and room.queue:
            pos = max(1, min(int(payload.insert_index), len(room.queue)))
            room.queue[pos:pos] = fetched
        else:
            was_empty = len(room.queue) == 0
            room.queue.extend(fetched)
            if was_empty:
                room.queue_index = 0
                room.position_ms = 0
                room.is_playing = True
                room.updated_at_ms = now_ms()
                room.reset_scrobble_state()
            elif room.fair_queue:
                room.interleave_fair_queue()
        await room.broadcast_state()

    return {"ok": True, "added": len(fetched)}


@app.post("/api/rooms/{room_id}/control")
async def room_control(
    room_id: str,
    payload: ControlRequest,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    room, is_host, member_id, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    act = payload.action
    if act == "vote_skip":
        if not room.vote_skip_enabled:
            raise HTTPException(status_code=403, detail="Vote-to-skip is disabled in this room.")
    elif not is_host and not room.guests_can_control:
        if not (act == "next" and room.vote_skip_enabled):
            raise HTTPException(status_code=403, detail="Only the host can currently control playback.")

    def _do_skip(ts_now: int) -> None:
        if not room.queue:
            return
        if len(room.queue) > 1:
            played = room.queue.pop(0)
            room.push_history(played)
            if room.repeat_mode == "all":
                requeue = dict(played)
                requeue["qid"] = secrets.token_hex(4)
                room.queue.append(requeue)
            room.queue_index = 0
            room.position_ms = 0
            room.is_playing = True
        elif room.repeat_mode == "all":
            room.push_history(room.queue[0])
            room.queue[0]["qid"] = secrets.token_hex(4)
            room.position_ms = 0
            room.is_playing = True
        else:
            played = room.queue.pop(0)
            room.push_history(played)
            room.queue_index = -1
            room.position_ms = 0
            room.is_playing = False
        room.updated_at_ms = ts_now
        room.reset_scrobble_state()

    async with room.lock:
        ts = now_ms()
        if act == "play":
            if room.queue and room.queue_index < 0:
                room.queue_index = 0
            if room.current_track():
                room.position_ms = room.current_position_ms(ts)
                room.is_playing = True
                room.updated_at_ms = ts
        elif act == "pause":
            room.position_ms = room.current_position_ms(ts)
            room.is_playing = False
            room.updated_at_ms = ts
        elif act == "toggle":
            if room.is_playing:
                room.position_ms = room.current_position_ms(ts)
                room.is_playing = False
            elif room.current_track():
                room.is_playing = True
            room.updated_at_ms = ts
        elif act == "seek" and payload.position_ms is not None:
            room.position_ms = max(0, int(payload.position_ms))
            room.updated_at_ms = ts
        elif act == "next":
            if room.queue:
                if room.vote_skip_enabled and not is_host:
                    voter_id = member_id
                    if voter_id in room.skip_votes:
                        room.skip_votes.discard(voter_id)
                    else:
                        room.skip_votes.add(voter_id)
                    if len(room.skip_votes) >= room.vote_skip_needed():
                        _do_skip(ts)
                else:
                    _do_skip(ts)
        elif act == "vote_skip":
            if room.queue and room.vote_skip_enabled:
                voter_id = "host" if is_host else member_id
                if voter_id in room.skip_votes:
                    room.skip_votes.discard(voter_id)
                else:
                    room.skip_votes.add(voter_id)
                if len(room.skip_votes) >= room.vote_skip_needed():
                    _do_skip(ts)
        elif act == "prev":
            if room.queue and room.current_position_ms(ts) > 3500:
                room.position_ms = 0
                room.updated_at_ms = ts
            elif room.history:
                prev_track = room.history.pop(0)
                prev_track.pop("played_at_ms", None)
                prev_track["qid"] = secrets.token_hex(4)
                room.queue.insert(0, prev_track)
                room.queue_index = 0
                room.position_ms = 0
                room.is_playing = True
                room.updated_at_ms = ts
                room.reset_scrobble_state()
            elif room.queue:
                room.position_ms = 0
                room.updated_at_ms = ts
        elif act == "jump" and payload.index is not None:
            idx = int(payload.index)
            if 0 <= idx < len(room.queue):
                if idx > 0:
                    target = room.queue.pop(idx)
                    old_cur = room.queue.pop(0)
                    room.push_history(old_cur)
                    room.queue.insert(0, target)
                room.queue_index = 0
                room.position_ms = 0
                room.is_playing = True
                room.updated_at_ms = ts
                room.reset_scrobble_state()
        elif act == "remove" and payload.index is not None:
            idx = int(payload.index)
            if 0 <= idx < len(room.queue):
                room.queue.pop(idx)
                if not room.queue:
                    room.queue_index = -1
                    room.is_playing = False
                    room.position_ms = 0
                    room.updated_at_ms = ts
                    room.reset_scrobble_state()
                elif idx == 0:
                    room.queue_index = 0
                    room.position_ms = 0
                    room.updated_at_ms = ts
                    room.reset_scrobble_state()
        elif act == "move" and payload.index is not None and payload.to_index is not None:
            src = int(payload.index)
            dst = int(payload.to_index)
            # Only allow reordering upcoming tracks (indices 1..N-1); keep currently playing track pinned at 0
            if 1 <= src < len(room.queue) and 1 <= dst < len(room.queue) and src != dst:
                item = room.queue.pop(src)
                room.queue.insert(dst, item)
        elif act == "clear":
            cur = room.current_track()
            if cur:
                # Keep current track playing without resetting position_ms / updated_at_ms
                room.queue = [cur]
                room.queue_index = 0
            else:
                room.queue = []
                room.queue_index = -1
                room.is_playing = False
                room.position_ms = 0
                room.updated_at_ms = ts
                room.reset_scrobble_state()
        elif act == "clear_history":
            room.history.clear()
        elif act == "shuffle":
            if len(room.queue) > 2:
                head = room.queue[:1]
                tail = room.queue[1:]
                random.shuffle(tail)
                room.queue = head + tail
        elif act == "dedupe":
            if len(room.queue) > 1:
                seen_ids = {room.queue[0].get("id")}
                new_tail: list[dict[str, Any]] = []
                for tr in room.queue[1:]:
                    tid = tr.get("id")
                    if tid in seen_ids:
                        continue
                    seen_ids.add(tid)
                    new_tail.append(tr)
                room.queue = [room.queue[0]] + new_tail
        elif act == "fair_queue":
            room.fair_queue = (not room.fair_queue) if payload.enabled is None else bool(payload.enabled)
            if room.fair_queue:
                room.interleave_fair_queue()
        elif act == "auto_dj":
            room.auto_dj = (not room.auto_dj) if payload.enabled is None else bool(payload.enabled)
        elif act == "repeat":
            if payload.repeat_mode in {"off", "all", "one"}:
                room.repeat_mode = payload.repeat_mode
            else:
                order = ["off", "all", "one"]
                room.repeat_mode = order[(order.index(room.repeat_mode) + 1) % 3]
        elif act == "crossfade" and payload.crossfade_sec is not None:
            room.crossfade_sec = max(0, min(10, int(payload.crossfade_sec)))
        else:
            raise HTTPException(status_code=400, detail="Unknown action.")

        await room.broadcast_state()

    if room.auto_dj and len(room.queue) <= 1:
        asyncio.create_task(maybe_trigger_auto_dj(room))

    return {"ok": True}


# ---------- Authenticated Audio & Cover Proxy ----------

@app.get("/api/rooms/{room_id}/stream/{song_id}")
async def proxy_stream(
    room_id: str,
    song_id: str,
    request: Request,
    quality: str = Query(default="flac"),
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
):
    room, is_host, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    # Only allow streaming tracks that are currently in the room's queue or recent history (or host)
    in_room = any(t.get("id") == song_id for t in room.queue) or any(t.get("id") == song_id for t in room.history)
    if not is_host and not in_room:
        raise HTTPException(status_code=403, detail="Track is not in the current room.")

    safe_quality = quality if quality in ALLOWED_QUALITIES else "flac"
    range_header = request.headers.get("range")
    req = subsonic.build_stream_request(room.host_creds, song_id, safe_quality, range_header=range_header)
    upstream = await subsonic._http.send(req, stream=True)

    forward_headers: dict[str, str] = {
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
    }
    for h in ("content-type", "content-length", "content-range", "accept-ranges"):
        if h in upstream.headers:
            forward_headers[h.title()] = upstream.headers[h]

    async def body_iter():
        try:
            async for chunk in upstream.aiter_bytes(chunk_size=65536):
                yield chunk
        finally:
            await upstream.aclose()

    try:
        return StreamingResponse(
            body_iter(),
            status_code=upstream.status_code,
            headers=forward_headers,
        )
    except BaseException:
        await upstream.aclose()
        raise


@app.get("/api/rooms/{room_id}/cover/{size}/{cover_id}.jpg")
@app.get("/api/rooms/{room_id}/cover/{cover_id}.jpg")
@app.get("/api/rooms/{room_id}/cover/{cover_id}")
async def proxy_cover(
    room_id: str,
    cover_id: str,
    size: int = 400,
    nj_host_session: str | None = Cookie(default=None),
    nj_guest_session: str | None = Cookie(default=None),
):
    room, _, _, _ = authorize_room_member(room_id, nj_host_session, nj_guest_session)
    safe_size = max(64, min(1024, int(size)))
    try:
        data, ctype = await subsonic.fetch_cover(room.host_creds, cover_id, size=safe_size)
    except Exception:
        raise HTTPException(status_code=404, detail="Cover not found.")
    return Response(
        content=data,
        media_type=ctype,
        headers={"Cache-Control": "private, max-age=86400"},
    )


# ---------- WebSocket Sync & Chat ----------

@app.websocket("/ws/{room_id}")
async def ws_room(websocket: WebSocket, room_id: str):
    if not _ws_origin_allowed(websocket):
        await websocket.close(code=4003)
        return
    host_cookie = websocket.cookies.get(HOST_COOKIE)
    guest_cookie = websocket.cookies.get(GUEST_COOKIE)
    try:
        room, is_host, client_id, nickname = authorize_room_member(room_id, host_cookie, guest_cookie)
    except HTTPException:
        await websocket.close(code=4003)
        return

    await websocket.accept()
    # Give each tab a unique suffix for host if open in multiple tabs, keep guest_id clean
    conn_id = f"{client_id}:{secrets.token_hex(3)}" if is_host else client_id
    conn = ListenerConn(client_id=conn_id, nickname=nickname, is_host=is_host, ws=websocket)

    async with room.lock:
        room.listeners[conn_id] = conn
        await room.broadcast_state()

    try:
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")
            if mtype == "ping":
                await websocket.send_json({"type": "pong", "t0": msg.get("t0", 0), "server_now": now_ms()})
            elif mtype == "quality":
                q = msg.get("quality", "flac")
                if q in ALLOWED_QUALITIES:
                    conn.quality = q
                    async with room.lock:
                        await room.broadcast_state()
            elif mtype == "reaction":
                kind = str(msg.get("kind") or "")
                if kind in {"heart", "flame", "sparkle", "thumb"}:
                    now_f = time.monotonic()
                    if now_f - conn.last_reaction_at >= 0.45:
                        conn.last_reaction_at = now_f
                        payload_rx = {
                            "type": "reaction",
                            "kind": kind,
                            "from": conn.nickname,
                            "is_host": conn.is_host,
                            "ts": now_ms(),
                        }
                        dead: list[str] = []
                        async with room.lock:
                            for cid, other in list(room.listeners.items()):
                                try:
                                    await other.ws.send_json(payload_rx)
                                except Exception:
                                    dead.append(cid)
                            for cid in dead:
                                room.listeners.pop(cid, None)
            elif mtype == "track_ended":
                # Sample-tight gapless advance triggered by client <audio> ended event (verified against duration)
                ended_qid = str(msg.get("qid") or "")
                async with room.lock:
                    cur = room.current_track()
                    if (
                        room.is_playing
                        and cur
                        and ended_qid
                        and str(cur.get("qid") or "") == ended_qid
                        and (
                            conn.is_host
                            or room.guests_can_control
                            or not any(c.is_host for c in room.listeners.values())
                        )
                        and room.crossfade_sec == 0
                    ):
                        dur_ms = int(cur.get("duration") or 0) * 1000
                        pos_ms = room.current_position_ms()
                        if dur_ms <= 0 or pos_ms >= max(0, dur_ms - 3500):
                            await advance_room_track(room)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        async with room.lock:
            if room.listeners.get(conn_id) is conn:
                room.listeners.pop(conn_id, None)
                if conn.is_host:
                    if not any(c.is_host for c in room.listeners.values()):
                        room.skip_votes.discard("host")
                else:
                    room.skip_votes.discard(conn.client_id)
                await room.broadcast_state()


# ---------- Frontend SPA Routes ----------

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", response_class=HTMLResponse)
@app.get("/r/{room_id}", response_class=HTMLResponse)
async def spa_index(room_id: str | None = None):
    return FileResponse(STATIC_DIR / "index.html")
