# Setup & Local Development Guide

Follow these instructions to set up the OnePlace Video Streaming Monorepo locally.

## Prerequisites
- **Node.js** (v18 or higher recommended)
- **NPM** (v9 or higher recommended)
- **PostgreSQL Database** (Local instance or Cloud provider like Neon)
- **Redis Cache Instance** (Local instance or Upstash REST endpoint)
- **Cloudflare R2 Bucket** (Or S3-compatible object storage)

---

## Environment Configuration

Create a `.env` file inside the `backend` folder:
`e:/funp/OnePlace/backend/.env`

### Required Environment Variables

```env
PORT=4000
DATABASE_URL=postgresql://<user>:<password>@<host>/<database>?sslmode=require
UPSTASH_REDIS_REST_URL=https://<your-redis-instance>.upstash.io
UPSTASH_REDIS_REST_TOKEN=<your-redis-rest-token>
JWT_SECRET=your-secure-jwt-secret-key-change-this

# Cloudflare R2 Credentials (S3 Compatible)
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
R2_BUCKET_NAME=oneplace
R2_PUBLIC_URL=https://your-custom-or-r2-subdomain.r2.cloudflarestorage.com
```

---

## Local Setup

### 1. Install Dependencies
Run the install command in the root folder (which will install root dependencies) and compile/install inside packages:
```bash
# In the root folder:
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 2. Seeding the Database
Set up the tables and default admin account:
```bash
# In the backend directory:
npm run build
node dist/db/setup.js
```
This script reads `schema.sql` at the backend root, creates the tables (`users`, `episodes`, `watch_progress`), and seeds a default admin account:
- **Email**: `admin@oneplace.com`
- **Password**: `adminpassword123`

---

## Running the Application

In the monorepo root folder, run:
```bash
npm run dev
```

This starts both servers concurrently:
- **Frontend Client**: Runs at [http://localhost:3000](http://localhost:3000)
- **Backend API Server**: Runs at [http://localhost:4000](http://localhost:4000)

### Individual package commands:
- Run only Backend: `npm run dev:backend`
- Run only Frontend: `npm run dev:frontend`
