"""Lightweight smoke & regression tests for Unison.

Run from repo root:
    python3 tests/smoke_test.py
"""
from __future__ import annotations

import asyncio
import sys
import time
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import main  # noqa: E402
from app.subsonic import SubsonicClient, SubsonicCredentials  # noqa: E402


class _FakeWS:
    def __init__(self, headers: dict[str, str]):
        self.headers = headers


class SmokeTests(unittest.TestCase):
    def setUp(self) -> None:
        main._rate_buckets.clear()
        main.host_sessions.clear()
        main.guest_sessions.clear()
        main.rooms.clear()

    def test_frontend_uses_playlist_songs_key(self) -> None:
        app_js = (ROOT / "app" / "static" / "app.js").read_text(encoding="utf-8")
        self.assertIn("pl.songs", app_js)
        self.assertNotIn("pl.entries", app_js)

    def test_get_playlist_returns_songs_key(self) -> None:
        client = SubsonicClient("http://example.invalid")
        creds = SubsonicCredentials(username="u", password="p")
        fake_payload = {
            "playlist": {
                "id": "pl1",
                "name": "Test List",
                "songCount": 1,
                "entry": [{"id": "s1", "title": "Song 1", "artist": "Artist", "duration": 180}],
            }
        }
        with patch.object(client, "call", new=AsyncMock(return_value=fake_payload)):
            res = asyncio.run(client.get_playlist(creds, "pl1"))
        self.assertIn("songs", res)
        self.assertNotIn("entries", res)
        self.assertEqual(len(res["songs"]), 1)
        self.assertEqual(res["songs"][0]["id"], "s1")
        asyncio.run(client.close())

    def test_negative_lyrics_cache_expires(self) -> None:
        client = SubsonicClient("http://example.invalid")
        creds = SubsonicCredentials(username="u", password="p")

        async def _run() -> None:
            with patch.object(client, "call", new=AsyncMock(side_effect=RuntimeError("offline"))), \
                 patch.object(client, "_fetch_lrclib", new=AsyncMock(return_value=None)):
                empty = await client.get_lyrics(creds, "s-miss", artist="A", title="T")
            self.assertEqual(empty["lines"], [])
            # Simulate expiry of negative cache entry
            client._lyrics_cache_exp["s-miss"] = time.monotonic() - 1.0
            found_payload = {"synced": False, "lines": [{"start": None, "value": "hello"}], "lang": "", "source": "lrclib"}
            with patch.object(client, "call", new=AsyncMock(side_effect=RuntimeError("offline"))), \
                 patch.object(client, "_fetch_lrclib", new=AsyncMock(return_value=found_payload)):
                retry = await client.get_lyrics(creds, "s-miss", artist="A", title="T")
            self.assertEqual(len(retry["lines"]), 1)
            self.assertNotIn("s-miss", client._lyrics_cache_exp)
            await client.close()

        asyncio.run(_run())

    def test_rate_limit_blocks_after_threshold(self) -> None:
        for _ in range(3):
            main.check_rate_limit("login", "1.2.3.4", 3, 60.0)
        with self.assertRaises(main.HTTPException) as ctx:
            main.check_rate_limit("login", "1.2.3.4", 3, 60.0)
        self.assertEqual(ctx.exception.status_code, 429)

    def test_session_ttl_expiry_and_prune(self) -> None:
        creds = SubsonicCredentials(username="hostuser", password="pw")
        old_hs = main.HostSession(session_id="old-h", creds=creds, created_at=time.time() - main.HOST_SESSION_TTL_SEC - 10)
        fresh_hs = main.HostSession(session_id="new-h", creds=creds)
        main.host_sessions["old-h"] = old_hs
        main.host_sessions["new-h"] = fresh_hs

        old_gs = main.GuestSession(
            token="old-g",
            guest_id="g:1",
            room_id="r1",
            nickname="Guest",
            invite_token="inv",
            created_at=time.time() - main.GUEST_SESSION_TTL_SEC - 10,
        )
        main.guest_sessions["old-g"] = old_gs

        self.assertIsNone(main.get_host_session("old-h"))
        self.assertIs(main.get_host_session("new-h"), fresh_hs)
        main.prune_expired_sessions()
        self.assertNotIn("old-g", main.guest_sessions)
        self.assertIn("new-h", main.host_sessions)

    def test_ws_origin_check(self) -> None:
        self.assertTrue(main._ws_origin_allowed(_FakeWS({"host": "jam.example.org"})))
        self.assertTrue(main._ws_origin_allowed(_FakeWS({"host": "jam.example.org", "origin": "https://jam.example.org"})))
        self.assertTrue(
            main._ws_origin_allowed(
                _FakeWS({"host": "127.0.0.1:4534", "x-forwarded-host": "jam.example.org", "origin": "https://jam.example.org"})
            )
        )
        self.assertFalse(
            main._ws_origin_allowed(_FakeWS({"host": "jam.example.org", "origin": "https://evil.example.com"}))
        )

    def test_unique_host_tabs_do_not_exhaust_max_listeners(self) -> None:
        creds = SubsonicCredentials(username="hostuser", password="pw")
        room = main.Room(
            room_id="r1",
            name="Test",
            host_username="hostuser",
            host_creds=creds,
            invite_token="invite1234",
            max_listeners=2,
        )
        room.listeners["host:a"] = main.ListenerConn("host:a", "hostuser", True, types.SimpleNamespace())
        room.listeners["host:b"] = main.ListenerConn("host:b", "hostuser", True, types.SimpleNamespace())
        main.rooms["r1"] = room

        req = types.SimpleNamespace(
            client=types.SimpleNamespace(host="127.0.0.1"),
            headers={},
            url=types.SimpleNamespace(scheme="https"),
        )
        resp = main.Response()
        payload = main.JoinRoomRequest(invite_token="invite1234", nickname="Alice")
        out = asyncio.run(main.join_room("r1", payload, req, resp))
        self.assertTrue(out["ok"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
