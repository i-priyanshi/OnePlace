# Engineering Worklog

This log tracks engineering tasks, feature implementations, and system upgrades performed on the OnePlace codebase.

---

## Log: June 26-27, 2026 - Episode Thumbnails & Caching Refactor

### 1. Dynamic Thumbnail Generation
- **Transcoding Hook**: Added a screenshot command during FFmpeg transcoding in `transcoder.ts`. It takes a snapshot at 62 seconds (1:02 timestamp) and saves it as `thumbnail.jpg`.
- **R2 MIME Type Mapping**: Extended the concurrent R2 upload loop in `episode.controller.ts` to detect `.jpg` and `.jpeg` extensions, setting the Content-Type to `image/jpeg`.
- **Database Entry**: Stored the key `episodes/ep_<num>/thumbnail.jpg` in the `thumbnail_url` column of the `episodes` table.
- **Dynamic Stream Serving**: Configured the existing stream route (`/stream/:filename`) to seamlessly serve the thumbnail image file.

### 2. Batch Seeding Utility
- **Batch Script**: Created `backend/src/utils/generateThumbnailsBatch.ts` to retroactively generate thumbnails for all existing episodes.
- **MPEG-TS Handling**: For each episode without a thumbnail, the script downloads HLS video segment 10 (`episode_<num>_010.ts`) from Cloudflare R2, extracts the frame at 0.1s using a direct FFmpeg subcommand, uploads the resulting image to R2, updates PostgreSQL, and clears Redis caches.
- **Result**: Seeding run successfully completed, creating thumbnails for all 33 existing episodes in the database.

### 3. Caching & Watch Progress Refactor
- **Redis Cache Reduction**: Removed caching for `episode:detail:*` and `continue:watching:*` Redis keys. Single-record queries are now fetched directly from the PostgreSQL database, resolving cache invalidation bugs and reducing memory usage.
- **LocalStorage Buffering**: Refactored the `HlsPlayer` component to save progress in browser `localStorage` under the key `episode_progress_${episodeId}` every 30 seconds.
- **DB Write Mitigation**: Restricted backend calls to `/api/progress` to write to PostgreSQL only when the player is paused, unmounted (page exit), or when playback ends (which also clears the local storage item).

### 4. Gitignore Consolidation
- **Root Gitignore**: Created a master `.gitignore` file in the root `OnePlace` folder to cover both frontend, backend, database scripts, local configuration, and temp files.
- **Subfolder Gitignore**: Deleted the redundant `.gitignore` inside the `/frontend` subfolder.
