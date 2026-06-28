# Architectural Decisions (ADR)

This log documents the key design and architectural decisions made in the OnePlace streaming codebase.

---

## ADR 0001: Caching Strategy - Cache Static Lists Only

### Status
Approved

### Context
Initially, the backend cached several database queries in Redis, including:
1. The list of episodes (`episodes:list:*`)
2. Detailed metadata of single episodes (`episode:detail:<id>`)
3. The continue watching record of a user (`continue:watching:<userId>`)

Since `watch_progress` (and thus `continue_watching`) changes constantly as a user plays videos, caching `continue:watching` resulted in high invalidation overhead on Redis (keys deleted on every progress tick) and stale-cache risks. Similarly, episode details are static and queried by primary key, which PostgreSQL fetches instantly without cache overhead.

### Decision
- **Redis Caching**: Only cache the static lists of episodes (`episodes:list:*`).
- **Direct Queries**: Fetch individual episode details and user continue watching records directly from PostgreSQL on every request.
- **Cache Invalidation**: On new uploads or deletions, invalidate only the `episodes:list:*` keys.

### Consequences
- Decreased Redis memory footprint and API overhead.
- Removed stale-cache bugs for user watch progress tracking.
- Simple, predictable database querying.

---

## ADR 0002: Watch Progress LocalStorage Buffering

### Status
Approved

### Context
Persisting watch progress to the backend database too frequently (e.g., every few seconds) during active video playback hammers the server and database, especially with concurrent viewers.

### Decision
- Refactored HlsPlayer to save progress locally in browser `localStorage` under `episode_progress_${episodeId}` every 30 seconds.
- Sync progress to the PostgreSQL database via `/api/progress` only on critical player events:
  1. **Pause**: When the user pauses playback.
  2. **Unmount (Exit)**: When the user navigates away or closes the player.
  3. **End**: When the video finishes (which also clears the `localStorage` key).
- On initial video load, load progress from `localStorage` if present, falling back to PostgreSQL if empty.

### Consequences
- Drastically reduced network traffic (only 1 API write per pause/exit instead of writes every 30 seconds).
- Saved database write operations and system resources.
- Safe, instant resume state (local state is immediately available).

---

## ADR 0003: 1:02 Preview Thumbnail Extraction

### Status
Approved

### Context
Continue Watching cards in the dashboard require a visual preview (thumbnail) of the episode. Previously, there was no thumbnail image generated, displaying a generic icon instead.

### Decision
- During HLS transcoding of uploaded MP4 files, run a parallel FFmpeg command to extract a single frame at the `1:02` (62 seconds) mark.
- Save the frame as `thumbnail.jpg` in the HLS segment output folder.
- Upload it to Cloudflare R2 alongside the HLS playlist files and segment files under `image/jpeg` content-type.
- Save `thumbnail_url` pointing to `episodes/ep_<num>/thumbnail.jpg` in the database.
- Upgraded cards in the frontend to render the thumbnail, scaling smoothly on hover.

### Consequences
- Implemented high-fidelity previews.
- Fast, zero-config rendering (streamed through the same HLS segment endpoint: `/stream/thumbnail.jpg`).
