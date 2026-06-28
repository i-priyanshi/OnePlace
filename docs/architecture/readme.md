# System Architecture

OnePlace is a modern, high-performance streaming platform built with a decoupled monorepo architecture. It supports adaptive bitrate HLS (HTTP Live Streaming) with zero lag, secure cloud-based media delivery, watch progress persistence, and user approval workflows.

## System Overview

The system is split into two major packages: a **frontend client** and a **backend API server**, backed by cloud infrastructure.

```mermaid
graph TD
    Client[Next.js Frontend Client]
    API[Express TypeScript Backend]
    DB[(PostgreSQL Database - Neon)]
    Redis[(Redis Cache - Upstash)]
    R2[(Cloudflare R2 Storage)]

    Client -->|API Requests & JSON| API
    Client -->|Streams HLS Segments| R2
    API -->|Metadata & Users| DB
    API -->|Caches Episode List| Redis
    API -->|Concurrently Uploads Media| R2
```

---

## Technical Stack

### Frontend (`/frontend`)
- **Framework**: [Next.js](https://nextjs.org/) (App Router, Client-Side Rendering with React hooks)
- **Styling**: Vanilla CSS with modern dark mode styling & Tailwind CSS
- **Icons**: Lucide React
- **HLS Playback**: `hls.js` integrated into a custom HTML5 media player component (`HlsPlayer.tsx`)
- **Client Storage**: `localStorage` (used for progress synchronization buffer)

### Backend (`/backend`)
- **Server Framework**: Express with Node.js written in TypeScript
- **Database**: PostgreSQL (pg client)
- **Caching**: Redis client (@upstash/redis)
- **Media Processing**: `fluent-ffmpeg` and `ffmpeg-static` for HLS transcoding and frame extraction
- **Cloud Storage**: AWS SDK S3 client configured for Cloudflare R2
- **Auth**: JWT (JSON Web Tokens) & bcrypt password hashing

---

## Core Media Pipeline

When an administrator uploads a new episode, the backend processes it asynchronously using an optimized media processing pipeline:

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant Server as Express Server
    participant FFmpeg as FFmpeg Binary
    participant R2 as Cloudflare R2
    participant DB as PostgreSQL DB

    Admin->>Server: Upload MP4 Video
    Server->>FFmpeg: Transcode to HLS (.m3u8 & 6s .ts segments)
    Server->>FFmpeg: Extract preview frame at 1:02 timestamp (thumbnail.jpg)
    Note over Server: Read processed output directory
    Server->>R2: Upload HLS files & thumbnail concurrently (Batch size = 30)
    Server->>DB: Save video_url & thumbnail_url metadata
    Server->>Server: Clean up local temp processing files
    Server-->>Admin: Return success message
```

1. **Ingestion**: The user uploads an MP4 video file through the admin portal.
2. **Transcoding**: The backend uses the static FFmpeg binary to transcode the video into a baseline-profile HLS stream with 6-second segment lengths (`.ts` files) and an `.m3u8` playlist index.
3. **Thumbnail Generation**: FFmpeg seeks to the `1:02` (62s) timestamp to extract a single frame saved as `thumbnail.jpg`.
4. **Cloud Upload**: All processed HLS segments, playlists, and thumbnails are concurrently uploaded to a Cloudflare R2 bucket in batches of 30 using S3 client commands.
5. **Database Storage**: The file keys (`episodes/ep_<num>/episode_<num>.m3u8` and `episodes/ep_<num>/thumbnail.jpg`) are saved to the `episodes` table.
6. **Local Cleanup**: Temporary files are purged from the server's disk to prevent memory and disk leaks.
