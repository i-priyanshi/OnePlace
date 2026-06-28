# API Specification

The OnePlace REST API server runs by default at `http://localhost:4000/api`.

---

## Authentication
Routes marked with **[🔒 Secure]** require a JWT access token sent in the HTTP headers:
`Authorization: Bearer <your-access-token>`

---

## Authentication Endpoints

### 1. Register User
`POST /auth/register`
- **Request Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "securepassword123"
  }
  ```
- **Response**:
  ```json
  {
    "message": "Registration successful. Waiting for admin approval.",
    "user": {
      "id": 4,
      "email": "user@example.com",
      "role": "viewer",
      "is_approved": false
    }
  }
  ```

### 2. Login User
`POST /auth/login`
- **Request Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "securepassword123"
  }
  ```
- **Response**:
  ```json
  {
    "message": "Login successful",
    "token": "eyJhbGciOi...",
    "user": {
      "id": 4,
      "email": "user@example.com",
      "role": "viewer"
    }
  }
  ```

---

## Admin Endpoints

### 1. Get Pending Signups **[🔒 Secure - Admin Only]**
`GET /admin/pending-users`
- **Response**: List of viewers waiting for signup approval.

### 2. Approve Viewer Signup **[🔒 Secure - Admin Only]**
`POST /admin/approve/:userId`
- **Response**: Success message and approved user record.

### 3. Reject Viewer Signup **[🔒 Secure - Admin Only]**
`DELETE /admin/reject/:userId`
- **Response**: Success message.

---

## Episode Endpoints

### 1. List Episodes **[🔒 Secure]**
`GET /episodes`
- **Query Parameters**:
  - `search` (Optional): Query string to search by episode number or title/description.
- **Response**: List of episodes including play progress.

### 2. Get Episode Detail **[🔒 Secure]**
`GET /episodes/:id`
- **Response**: Episode detail object containing stream URL (`video_url`) and thumbnail image URL (`thumbnail_url`).

### 3. Upload New Episode **[🔒 Secure - Admin Only]**
`POST /episodes`
- **Request (Multipart Form Data)**:
  - `episode_number` (Integer, range 500-1000)
  - `title` (String)
  - `description` (String)
  - `video` (MP4 File stream)
- **Response**: Transcoding confirmation and saved metadata record.

### 4. Delete Episode **[🔒 Secure - Admin Only]**
`DELETE /episodes/:id`
- **Response**: Confirmation message. Remotely deletes all segments/playlist files from Cloudflare R2 bucket.

---

## Play Progress Endpoints

### 1. Get Play Progress **[🔒 Secure]**
`GET /progress/:episodeId`
- **Response**:
  ```json
  {
    "progressSeconds": 142
  }
  ```

### 2. Update Play Progress **[🔒 Secure]**
`POST /progress`
- **Request Body**:
  ```json
  {
    "episodeId": 3,
    "progressSeconds": 240
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "progressSeconds": 240
  }
  ```

### 3. Fetch Continue Watching Episode **[🔒 Secure]**
`GET /episodes/continue-watching`
- **Response**: The single most recent partially-watched episode for the user (progress is > 5s and < duration - 15s).

---

## Streaming Routes (Public/Internal)

### 1. Stream Adaptive HLS Playlist
`GET /episodes/:id/stream/episode_${episode_number}.m3u8`
- Serves the adaptive bitrate HLS playlist manifest.

### 2. Stream HLS Segment File
`GET /episodes/:id/stream/:filename`
- Stream individual media segments (e.g. `.ts` files) or preview thumbnails (`thumbnail.jpg`) fetched from Cloudflare R2.
