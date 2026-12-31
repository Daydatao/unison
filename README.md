# Unison

**Self-hosted synchronized listening rooms for Navidrome and OpenSubsonic servers.**

Bring your own music library, start a room, and share a link — friends join right from their browser with no app install and no server account required. Built with FastAPI, WebSockets, and a zero-build vanilla HTML/CSS/JS frontend.

> **Disclaimer:** Unison is an independent, unofficial companion project. It is not affiliated with Navidrome or Spotify and does not host, bundle, or distribute any audio files.

---

## Features

- **Synced Listening Rooms:** Share an invite link (with instant rotation and guest kick). Everyone stays on a shared playback clock with dual-deck equal-power crossfade and smart WebSocket reconnect.
- **Per-Listener Audio Quality:** Each listener independently picks FLAC Lossless, MP3 320 kbps, Opus 192 kbps, or MP3 192 kbps — plus a clickable audio tech-info popover (codec, bit depth, sample rate, channels, size, year, genre).
- **Queue, Playlists & Discovery:** Drag-and-drop queue reordering, Fair Queue interleaving, Auto-DJ, duplicate detection, debounced live search, playlist quick actions & right-click context menu (including atomic *Replace queue*), album hover-play, genres, Discover presets, and similar-track seeding.
- **Synchronized Lyrics:** Uses embedded/sidecar OpenSubsonic lyrics with automatic [LRCLIB](https://lrclib.net) fallback, LRU caching (with short negative-hit TTL), manual scroll pause + jump-back button, and per-track sync offset (`±0.5 s`).
- **Cinema Mode:** Fullscreen stage (`C`) with cover-derived ambient background and dynamic accent color, large centered lyrics, and an open transparent queue drawer (`F`).
- **WebAudio Visualizer:** 6 HiDPI-scaled, accent-tinted modes (**Bars**, **Mirror**, **Area**, **Waveform**, **Halo**, **Pulse**), adjustable sensitivity (*Subtle* / *Normal* / *Bold*), and Cinema placement (*Under cover* / *Full width*).
- **Social Controls:** Live SVG reactions, optional Vote-to-Skip (`>50%`), listener presence avatars, and configurable guest permissions.
- **Desktop, Tablet & Mobile Ready:** Responsive Hi-Fi layout with dedicated polish for desktop browsers, tablets, and phones (safe-area insets, touch targets, no iOS input auto-zoom).
- **Keyboard Shortcuts:** `Space`, `←/→`, `↑/↓`, `M`, `N`/`P`, `L`, `F`, `C`, `/`, `?`, `Esc`.

---

## Quick Start (Docker Compose)

1. **Clone the repository and create your `.env`:**

   ```bash
   git clone https://github.com/YOUR_USERNAME/unison.git
   cd unison
   cp .env.example .env
   ```

2. **Edit `.env` to point to your OpenSubsonic / Navidrome server:**

   ```env
   NAVIDROME_URL=http://your-navidrome-host:4533
   PORT=4534
   COOKIE_SECURE=auto
   TZ=UTC
   ```

   If Navidrome runs in another Docker Compose stack, uncomment the `networks:` section in `docker-compose.yml` so the container can resolve it by service name (e.g. `http://navidrome:4533`).

3. **Build and start:**

   ```bash
   docker compose build
   docker compose up -d
   ```

4. **Verify health:**

   ```bash
   curl http://127.0.0.1:4534/health
   # {"ok":true,"rooms":0}
   ```

5. Open `http://localhost:4534` (or your HTTPS reverse proxy URL), sign in with your Navidrome / OpenSubsonic account, create a room, and share the invite link.

---

## Running Behind a Reverse Proxy (Recommended for Public Access)

- Terminate **HTTPS** at your reverse proxy (Caddy, Nginx Proxy Manager, Traefik, etc.).
- Enable **WebSocket upgrade** headers (`Upgrade` / `Connection`) for `/ws/*`.
- Forward `Host`, `X-Forwarded-Host`, and `X-Forwarded-Proto` so cookie `Secure` flags and WebSocket `Origin` checks work accurately.
- Keep `COOKIE_SECURE=auto` (or set `COOKIE_SECURE=true` if only served over HTTPS).

---

## Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `NAVIDROME_URL` | `http://navidrome:4533` | Base URL of your OpenSubsonic / Navidrome server |
| `PORT` | `4534` | Host port mapped to container port `4534` |
| `COOKIE_SECURE` | `auto` | Set `Secure` cookie flag (`auto`, `true`, or `false`) |
| `TZ` | `UTC` | Container timezone |

---

## Security & Privacy Notes

- **No credentials stored on disk:** Rooms and sessions live strictly in memory (restarting the container resets active rooms and sessions).
- **Use a dedicated account:** Because OpenSubsonic token authentication requires the password in memory to sign requests, consider creating a dedicated **non-admin** Navidrome user for hosting rooms.
- **Built-in hardening:** Runs as a non-root container user (`appuser`), sets `HttpOnly` + `SameSite=Lax` cookies, applies rate limiting on `/api/auth/login` and `/api/rooms/{room_id}/join`, validates WebSocket `Origin` headers, and enforces server-side session TTLs.
- **Guest scoping:** Guests never enter server credentials and can only stream tracks currently in the room queue or recent history.

---

## Smoke Tests

Run the lightweight test suite inside the built image:

```bash
docker run --rm -v "$(pwd)/tests:/app/tests:ro" unison:local python3 tests/smoke_test.py
```

---

## Project Structure

```text
.
├── app/
│   ├── main.py          # FastAPI backend, room state machine, WebSocket sync, rate limiting
│   ├── subsonic.py      # Async OpenSubsonic / Navidrome client + LRCLIB lyrics fallback
│   └── static/          # Vanilla frontend (index.html, styles.css, app.js) — no build step
├── tests/
│   └── smoke_test.py    # Regression & contract smoke tests
├── Dockerfile           # Non-root Python 3.12-slim container
├── docker-compose.yml   # Standalone Compose setup
├── .env.example         # Environment configuration template
├── requirements.txt     # Python dependencies
└── LICENSE              # MIT License
```

---

## License

Released under the [MIT License](LICENSE).
