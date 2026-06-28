# Production Deployment Stack

This guide details the third-party services and configurations required to deploy OnePlace to a production environment.

---

## Cloud Services

### 1. Database: Neon (PostgreSQL)
- **Service**: [Neon Serverless Postgres](https://neon.tech/)
- **Configuration**:
  - Connection strings require SSL enabled: `sslmode=require` in URL.
  - Set up tables by executing `schema.sql` via Neon console or running the local DB setup script pointed to your production instance.

### 2. Cache: Upstash (Redis)
- **Service**: [Upstash Serverless Redis](https://upstash.com/)
- **Configuration**:
  - Requires REST connectivity since the backend utilizes `@upstash/redis` client (HTTP requests).
  - Set up the environment variables `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in your hosting provider's dashboard.

### 3. Object Storage: Cloudflare R2
- **Service**: [Cloudflare R2 Object Storage](https://www.cloudflare.com/developer-platform/r2/)
- **Configuration**:
  - Set up an S3-compatible bucket named `oneplace` (or customized, defined via `R2_BUCKET_NAME`).
  - Configure CORS policies on your R2 bucket to allow streaming media segments (.ts, .m3u8) to the frontend domains.
  - Enable Public access or custom domains for the bucket.

---

## Hosting Providers

### Backend Deployment (Express Server)
- **Platforms**: [Render](https://render.com/), [Railway](https://railway.app/), [Heroku](https://www.heroku.com/), or AWS Elastic Beanstalk.
- **Requirements**:
  - Must support installing the static FFmpeg binary (e.g., standard Node.js buildpacks usually include it or you can install it via packages). Since our backend package uses the `ffmpeg-static` npm package, it automatically downloads the matching binary for the system architecture on deployment!
  - **Build Command**: `npm --prefix backend run build`
  - **Start Command**: `npm --prefix backend start`
  - Configure all environment variables in the provider's Dashboard.

### Frontend Deployment (Next.js App)
- **Platforms**: [Vercel](https://vercel.com/) (recommended for Next.js), [Netlify](https://www.netlify.com/), or Amplify.
- **Build Command**: `npm --prefix frontend run build`
- **Start Command**: `npm --prefix frontend start`
- **Environment Variables**:
  - Ensure the frontend config can query the production backend server by setting the API base URL if different from localhost.
