from __future__ import annotations

import hashlib
import re
import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any

import httpx

_LRC_TAG_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
_LRC_META_RE = re.compile(r"^\[[a-zA-Z]+:.*\]$")


def _parse_lrc(lrc_text: str) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    for raw in lrc_text.splitlines():
        raw_s = raw.strip()
        if not raw_s or _LRC_META_RE.match(raw_s):
            continue
        tags = list(_LRC_TAG_RE.finditer(raw_s))
        if not tags:
            continue
        text = _LRC_TAG_RE.sub("", raw_s).strip()
        for m in tags:
            mins = int(m.group(1))
            secs = int(m.group(2))
            frac_s = m.group(3) or "0"
            if len(frac_s) == 1:
                ms_frac = int(frac_s) * 100
            elif len(frac_s) == 2:
                ms_frac = int(frac_s) * 10
            else:
                ms_frac = int(frac_s[:3])
            start_ms = (mins * 60 + secs) * 1000 + ms_frac
            lines.append({"start": start_ms, "value": text})
    lines.sort(key=lambda x: x["start"])
    return lines


@dataclass
class SubsonicCredentials:
    username: str
    password: str


class SubsonicError(Exception):
    pass


class SubsonicClient:
    def __init__(self, base_url: str, client_name: str = "Unison", api_version: str = "1.16.1") -> None:
        self.base_url = base_url.rstrip("/")
        self.client_name = client_name
        self.api_version = api_version
        self._http = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=httpx.Timeout(connect=10.0, read=30.0, write=30.0, pool=10.0),
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=30),
        )
        self._lyrics_http = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=5.0, read=8.0, write=5.0, pool=5.0),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            headers={"User-Agent": "Unison/1.0 (+https://lrclib.net)"},
        )
        self._lyrics_cache: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._lyrics_cache_exp: dict[str, float] = {}

    async def close(self) -> None:
        await self._http.aclose()
        await self._lyrics_http.aclose()

    def auth_params(self, creds: SubsonicCredentials) -> dict[str, str]:
        salt = secrets.token_hex(8)
        token = hashlib.md5(f"{creds.password}{salt}".encode("utf-8")).hexdigest()
        return {
            "u": creds.username,
            "t": token,
            "s": salt,
            "v": self.api_version,
            "c": self.client_name,
            "f": "json",
        }

    async def call(self, creds: SubsonicCredentials, endpoint: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        q = self.auth_params(creds)
        if params:
            for k, v in params.items():
                if v is not None:
                    q[k] = str(v)
        resp = await self._http.get(f"/rest/{endpoint}.view", params=q)
        resp.raise_for_status()
        data = resp.json().get("subsonic-response", {})
        if data.get("status") != "ok":
            err = data.get("error", {})
            raise SubsonicError(err.get("message", "Subsonic API error"))
        return data

    async def ping(self, creds: SubsonicCredentials) -> bool:
        try:
            await self.call(creds, "ping")
            return True
        except Exception:
            return False

    @staticmethod
    def normalize_song(song: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": str(song.get("id", "")),
            "title": song.get("title") or "Unknown Title",
            "artist": song.get("artist") or "Unknown Artist",
            "artistId": str(song.get("artistId", "")) if song.get("artistId") else "",
            "album": song.get("album") or "",
            "albumId": str(song.get("albumId", "")) if song.get("albumId") else "",
            "duration": int(song.get("duration") or 0),
            "track": song.get("track"),
            "year": song.get("year"),
            "suffix": (song.get("suffix") or "").upper(),
            "bitRate": song.get("bitRate"),
            "bitDepth": song.get("bitDepth"),
            "samplingRate": song.get("samplingRate"),
            "channelCount": song.get("channelCount"),
            "size": song.get("size"),
            "genre": song.get("genre") or "",
            "coverArt": str(song.get("coverArt") or song.get("albumId") or song.get("id") or ""),
            "contentType": song.get("contentType") or "",
        }

    async def search(self, creds: SubsonicCredentials, query: str, song_count: int = 30, album_count: int = 12, artist_count: int = 8) -> dict[str, Any]:
        data = await self.call(
            creds,
            "search3",
            {
                "query": query,
                "songCount": song_count,
                "albumCount": album_count,
                "artistCount": artist_count,
            },
        )
        res = data.get("searchResult3", {})
        songs = [self.normalize_song(s) for s in res.get("song", [])]
        albums = [
            {
                "id": str(a.get("id", "")),
                "name": a.get("name") or a.get("title") or "Unknown Album",
                "artist": a.get("artist") or "Unknown Artist",
                "year": a.get("year"),
                "songCount": a.get("songCount"),
                "coverArt": str(a.get("coverArt") or a.get("id") or ""),
            }
            for a in res.get("album", [])
        ]
        artists = [
            {
                "id": str(ar.get("id", "")),
                "name": ar.get("name") or "Unknown Artist",
                "albumCount": ar.get("albumCount"),
                "coverArt": str(ar.get("coverArt") or ar.get("id") or ""),
            }
            for ar in res.get("artist", [])
        ]
        return {"songs": songs, "albums": albums, "artists": artists}

    async def get_album(self, creds: SubsonicCredentials, album_id: str) -> dict[str, Any]:
        data = await self.call(creds, "getAlbum", {"id": album_id})
        alb = data.get("album", {})
        return {
            "id": str(alb.get("id", album_id)),
            "name": alb.get("name") or "Unknown Album",
            "artist": alb.get("artist") or "Unknown Artist",
            "year": alb.get("year"),
            "coverArt": str(alb.get("coverArt") or album_id),
            "songs": [self.normalize_song(s) for s in alb.get("song", [])],
        }

    async def get_artist(self, creds: SubsonicCredentials, artist_id: str) -> dict[str, Any]:
        data = await self.call(creds, "getArtist", {"id": artist_id})
        art = data.get("artist", {})
        albums = [
            {
                "id": str(a.get("id", "")),
                "name": a.get("name") or "Unknown Album",
                "artist": a.get("artist") or art.get("name") or "",
                "year": a.get("year"),
                "songCount": a.get("songCount"),
                "coverArt": str(a.get("coverArt") or a.get("id") or ""),
            }
            for a in art.get("album", [])
        ]
        return {
            "id": str(art.get("id", artist_id)),
            "name": art.get("name") or "Unknown Artist",
            "albums": albums,
        }

    async def get_playlists(self, creds: SubsonicCredentials) -> list[dict[str, Any]]:
        data = await self.call(creds, "getPlaylists")
        pls = data.get("playlists", {}).get("playlist", [])
        return [
            {
                "id": str(p.get("id", "")),
                "name": p.get("name") or "Unnamed Playlist",
                "songCount": int(p.get("songCount") or 0),
                "duration": int(p.get("duration") or 0),
                "owner": p.get("owner") or "",
                "coverArt": str(p.get("coverArt") or p.get("id") or ""),
            }
            for p in pls
        ]

    async def get_playlist(self, creds: SubsonicCredentials, playlist_id: str) -> dict[str, Any]:
        data = await self.call(creds, "getPlaylist", {"id": playlist_id})
        pl = data.get("playlist", {})
        return {
            "id": str(pl.get("id", playlist_id)),
            "name": pl.get("name") or "Unnamed Playlist",
            "songCount": int(pl.get("songCount") or 0),
            "songs": [self.normalize_song(s) for s in pl.get("entry", [])],
        }

    async def get_recent_albums(self, creds: SubsonicCredentials, list_type: str = "newest", size: int = 24) -> list[dict[str, Any]]:
        data = await self.call(creds, "getAlbumList2", {"type": list_type, "size": size})
        albums = data.get("albumList2", {}).get("album", [])
        return [
            {
                "id": str(a.get("id", "")),
                "name": a.get("name") or "Unknown Album",
                "artist": a.get("artist") or "Unknown Artist",
                "year": a.get("year"),
                "songCount": a.get("songCount"),
                "coverArt": str(a.get("coverArt") or a.get("id") or ""),
            }
            for a in albums
        ]

    async def get_song(self, creds: SubsonicCredentials, song_id: str) -> dict[str, Any]:
        data = await self.call(creds, "getSong", {"id": song_id})
        return self.normalize_song(data.get("song", {"id": song_id}))

    def _cache_lyrics(self, song_id: str, result: dict[str, Any], *, negative: bool = False) -> dict[str, Any]:
        self._lyrics_cache[song_id] = result
        self._lyrics_cache.move_to_end(song_id)
        if negative:
            self._lyrics_cache_exp[song_id] = time.monotonic() + 600.0
        else:
            self._lyrics_cache_exp.pop(song_id, None)
        while len(self._lyrics_cache) > 500:
            evicted_id, _ = self._lyrics_cache.popitem(last=False)
            self._lyrics_cache_exp.pop(evicted_id, None)
        return result

    def _lrclib_item_to_result(self, item: dict[str, Any]) -> dict[str, Any] | None:
        synced_txt = (item.get("syncedLyrics") or "").strip()
        if synced_txt:
            parsed = _parse_lrc(synced_txt)
            if parsed:
                return {"synced": True, "lines": parsed, "lang": "", "source": "lrclib"}
        plain_txt = (item.get("plainLyrics") or "").strip()
        if plain_txt:
            lines = [{"start": None, "value": ln} for ln in plain_txt.splitlines()]
            return {"synced": False, "lines": lines, "lang": "", "source": "lrclib"}
        if item.get("instrumental"):
            return {
                "synced": False,
                "lines": [{"start": None, "value": "♪ Instrumental"}],
                "lang": "",
                "source": "lrclib",
                "instrumental": True,
            }
        return None

    async def _fetch_lrclib(
        self,
        artist: str,
        title: str,
        album: str = "",
        duration: int | None = None,
    ) -> dict[str, Any] | None:
        artist_clean = artist.strip()
        title_clean = title.strip()
        if not title_clean:
            return None

        # 1. Exact lookup via /api/get
        params: dict[str, Any] = {"track_name": title_clean}
        if artist_clean:
            params["artist_name"] = artist_clean
        if album.strip():
            params["album_name"] = album.strip()
        if duration and duration > 0:
            params["duration"] = int(duration)
        try:
            resp = await self._lyrics_http.get("https://lrclib.net/api/get", params=params)
            if resp.status_code == 200:
                res = self._lrclib_item_to_result(resp.json())
                if res:
                    return res
        except Exception as exc:
            print(f"[lyrics] lrclib /api/get failed: {exc}", flush=True)

        # 2. Fallback search via /api/search (handles slight duration / album / remaster differences)
        search_queries: list[dict[str, Any]] = []
        if artist_clean:
            search_queries.append({"artist_name": artist_clean, "track_name": title_clean})
        # Also strip parenthetical/bracketed suffixes like "(Remastered)" or "[Live]" if needed
        stripped_title = re.sub(r"\s*[\(\[].*?[\)\]]\s*$", "", title_clean).strip()
        if stripped_title and stripped_title.lower() != title_clean.lower() and artist_clean:
            search_queries.append({"artist_name": artist_clean, "track_name": stripped_title})
        search_queries.append({"q": f"{artist_clean} {stripped_title or title_clean}".strip()})

        for qparams in search_queries:
            try:
                resp = await self._lyrics_http.get("https://lrclib.net/api/search", params=qparams)
                if resp.status_code != 200:
                    continue
                items = resp.json()
                if not isinstance(items, list) or not items:
                    continue

                def score_item(it: dict[str, Any]) -> tuple[int, int, float]:
                    has_synced = 1 if (it.get("syncedLyrics") or "").strip() else 0
                    has_plain = 1 if (it.get("plainLyrics") or "").strip() else 0
                    has_any = 1 if (has_synced or has_plain or it.get("instrumental")) else 0
                    it_dur = it.get("duration")
                    if duration and duration > 0 and isinstance(it_dur, (int, float)):
                        dur_diff = abs(float(it_dur) - float(duration))
                    else:
                        dur_diff = 0.0
                    dur_ok = 1 if dur_diff <= 15.0 else 0
                    return (has_any, dur_ok * 2 + has_synced * 2 + has_plain, -dur_diff)

                items.sort(key=score_item, reverse=True)
                for it in items:
                    res = self._lrclib_item_to_result(it)
                    if res:
                        return res
            except Exception as exc:
                print(f"[lyrics] lrclib /api/search failed: {exc}", flush=True)
        return None

    async def get_lyrics(
        self,
        creds: SubsonicCredentials,
        song_id: str,
        artist: str = "",
        title: str = "",
        album: str = "",
        duration: int | None = None,
    ) -> dict[str, Any]:
        cached = self._lyrics_cache.get(song_id)
        if cached is not None:
            exp = self._lyrics_cache_exp.get(song_id)
            if exp is not None and time.monotonic() >= exp:
                self._lyrics_cache.pop(song_id, None)
                self._lyrics_cache_exp.pop(song_id, None)
            else:
                self._lyrics_cache.move_to_end(song_id)
                return cached

        # 1. Local embedded / sidecar lyrics from Navidrome (OpenSubsonic)
        try:
            data = await self.call(creds, "getLyricsBySongId", {"id": song_id})
            items = data.get("lyricsList", {}).get("structuredLyrics", [])
            if items:
                item = next((x for x in items if x.get("synced")), items[0])
                lines = [
                    {
                        "start": int(ln.get("start")) if ln.get("start") is not None else None,
                        "value": str(ln.get("value") or ""),
                    }
                    for ln in item.get("line", [])
                ]
                if lines:
                    return self._cache_lyrics(
                        song_id,
                        {
                            "synced": bool(item.get("synced")),
                            "lines": lines,
                            "lang": item.get("lang", ""),
                            "source": "navidrome",
                        },
                    )
        except Exception:
            pass

        # 2. Legacy Navidrome getLyrics
        if artist or title:
            try:
                data = await self.call(creds, "getLyrics", {"artist": artist, "title": title})
                txt = (data.get("lyrics") or {}).get("value") or ""
                if txt.strip():
                    lines = [{"start": None, "value": line} for line in txt.splitlines()]
                    return self._cache_lyrics(
                        song_id,
                        {"synced": False, "lines": lines, "lang": "", "source": "navidrome"},
                    )
            except Exception:
                pass

        # 3. Online fallback via LRCLIB (same source Feishin uses)
        if artist or title:
            lrc_res = await self._fetch_lrclib(artist=artist, title=title, album=album, duration=duration)
            if lrc_res:
                return self._cache_lyrics(song_id, lrc_res)

        return self._cache_lyrics(
            song_id,
            {"synced": False, "lines": [], "lang": "", "source": ""},
            negative=True,
        )

    async def scrobble(
        self,
        creds: SubsonicCredentials,
        song_id: str,
        submission: bool = True,
        time_ms: int | None = None,
    ) -> bool:
        params: dict[str, Any] = {
            "id": song_id,
            "submission": "true" if submission else "false",
        }
        if time_ms is not None and submission:
            params["time"] = str(int(time_ms))
        try:
            await self.call(creds, "scrobble", params)
            return True
        except Exception as exc:
            print(f"[scrobble] failed for song={song_id} submission={submission}: {exc}", flush=True)
            return False

    async def get_similar_songs(
        self,
        creds: SubsonicCredentials,
        song_id: str,
        count: int = 15,
    ) -> list[dict[str, Any]]:
        for endpoint, key in (("getSimilarSongs2", "similarSongs2"), ("getSimilarSongs", "similarSongs")):
            try:
                data = await self.call(creds, endpoint, {"id": song_id, "count": count})
                songs = data.get(key, {}).get("song", [])
                if songs:
                    return [self.normalize_song(s) for s in songs]
            except Exception:
                continue
        return []

    async def get_genres(self, creds: SubsonicCredentials) -> list[dict[str, Any]]:
        data = await self.call(creds, "getGenres")
        genres = data.get("genres", {}).get("genre", [])
        out = [
            {
                "name": str(g.get("value") or g.get("name") or "").strip(),
                "songCount": int(g.get("songCount") or 0),
                "albumCount": int(g.get("albumCount") or 0),
            }
            for g in genres
        ]
        out = [g for g in out if g["name"] and g["songCount"] > 0]
        out.sort(key=lambda x: (-x["songCount"], x["name"].lower()))
        return out

    async def get_random_songs(
        self,
        creds: SubsonicCredentials,
        size: int = 30,
        genre: str | None = None,
        from_year: int | None = None,
        to_year: int | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"size": max(1, min(100, int(size)))}
        if genre:
            params["genre"] = genre
        if from_year is not None:
            params["fromYear"] = int(from_year)
        if to_year is not None:
            params["toYear"] = int(to_year)
        data = await self.call(creds, "getRandomSongs", params)
        songs = data.get("randomSongs", {}).get("song", [])
        return [self.normalize_song(s) for s in songs]

    async def get_songs_by_genre(
        self,
        creds: SubsonicCredentials,
        genre: str,
        count: int = 40,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        data = await self.call(
            creds,
            "getSongsByGenre",
            {"genre": genre, "count": max(1, min(100, int(count))), "offset": max(0, int(offset))},
        )
        songs = data.get("songsByGenre", {}).get("song", [])
        return [self.normalize_song(s) for s in songs]

    def build_stream_request(
        self,
        creds: SubsonicCredentials,
        song_id: str,
        quality: str,
        range_header: str | None = None,
    ) -> httpx.Request:
        params = self.auth_params(creds)
        params["id"] = song_id
        if quality == "flac":
            params["format"] = "raw"
        elif quality == "mp3_320":
            params["format"] = "mp3"
            params["maxBitRate"] = "320"
        elif quality == "mp3_192":
            params["format"] = "mp3"
            params["maxBitRate"] = "192"
        elif quality == "opus_192":
            params["format"] = "opus"
            params["maxBitRate"] = "192"
        else:
            params["format"] = "raw"

        headers: dict[str, str] = {}
        if range_header:
            headers["Range"] = range_header
        return self._http.build_request("GET", "/rest/stream.view", params=params, headers=headers)

    async def fetch_cover(self, creds: SubsonicCredentials, cover_id: str, size: int = 512) -> tuple[bytes, str]:
        params = self.auth_params(creds)
        params["id"] = cover_id
        params["size"] = str(size)
        resp = await self._http.get("/rest/getCoverArt.view", params=params)
        resp.raise_for_status()
        return resp.content, resp.headers.get("content-type", "image/jpeg")
